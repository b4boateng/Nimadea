import logging
import os
from django.conf import settings as django_settings
from django.contrib.auth import authenticate
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.http import FileResponse
from django.contrib.auth.models import User
from django.utils.encoding import force_bytes
from django.utils.http import urlencode, urlsafe_base64_encode
from rest_framework.authtoken.models import Token
from rest_framework.authtoken.views import ObtainAuthToken
from rest_framework.permissions import AllowAny
from rest_framework.throttling import AnonRateThrottle, ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from .models import ChatMessage, Workspace, Document, IndexStore, UserProfile, UserSettings
from core.services.ai_service import BUSY_MESSAGE, NO_ANSWER_MESSAGE, UNAVAILABLE_MESSAGE, query_hosted_llm
from .services.flashcards import generate_flashcards
from .services.quiz import DIFFICULTY_GUIDES, QuizError, generate_feedback, generate_quiz
from .serializers import (
    WorkspaceSerializer,
    DocumentSerializer,
    ProfileSerializer,
    RegistrationSerializer,
    QuizFeedbackSerializer,
    PasswordResetRequestSerializer,
    PasswordResetConfirmSerializer,
    SettingsSerializer,
    ChatMessageSerializer,
)


logger = logging.getLogger(__name__)


def owned_workspace(request, workspace_id):
    return Workspace.objects.filter(pk=workspace_id, owner=request.user).first()


# A failed answer is not worth keeping in the history.
UNSAVED_REPLIES = {BUSY_MESSAGE, NO_ANSWER_MESSAGE, UNAVAILABLE_MESSAGE}
CHAT_HISTORY_LIMIT = 200
MAX_HOURS_PER_LOG = 24


def save_chat(request, workspace, *messages):
    """Store (role, fields) pairs in the workspace's chat history."""
    ChatMessage.objects.bulk_create([
        ChatMessage(workspace=workspace, owner=request.user, role=role, **fields)
        for role, fields in messages
    ])


MAX_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_EXTENSIONS = ('.pdf', '.txt', '.md', '.csv')


class ChatHistoryView(APIView):
    def get(self, request, pk):
        workspace = owned_workspace(request, pk)
        if not workspace:
            return Response({"error": "We couldn't find that notebook."}, status=status.HTTP_404_NOT_FOUND)
        recent = list(workspace.chat_messages.filter(owner=request.user).order_by('-id')[:CHAT_HISTORY_LIMIT])
        return Response(ChatMessageSerializer(reversed(recent), many=True).data)

    def delete(self, request, pk):
        workspace = owned_workspace(request, pk)
        if not workspace:
            return Response({"error": "We couldn't find that notebook."}, status=status.HTTP_404_NOT_FOUND)
        workspace.chat_messages.filter(owner=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class LoginView(ObtainAuthToken):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'


class RegisterView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'auth'
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        token, _ = Token.objects.get_or_create(user=user)
        return Response(
            {'token': token.key, 'user': {'id': user.id, 'username': user.username, 'email': user.email}},
            status=status.HTTP_201_CREATED,
        )


class PasswordResetThrottle(AnonRateThrottle):
    scope = 'password_reset'
    rate = '5/hour'


class PasswordResetRequestView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [PasswordResetThrottle]

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email']

        for user in User.objects.filter(email__iexact=email, is_active=True):
            if not user.has_usable_password():
                continue
            query = urlencode({
                'uid': urlsafe_base64_encode(force_bytes(user.pk)),
                'token': default_token_generator.make_token(user),
            })
            try:
                send_mail(
                    'Reset your StudyHub password',
                    f'A password reset was requested for the account "{user.username}".\n\n'
                    f'Choose a new password here:\n{django_settings.FRONTEND_URL}/auth/reset?{query}\n\n'
                    'The link works for one hour. If you did not request this, you can ignore this email.',
                    None,
                    [user.email],
                )
            except Exception:
                # Reply the same either way, so a failure cannot reveal which emails have accounts.
                logger.exception("Could not send a password reset email.")

        # The same reply either way, so this cannot be used to discover accounts.
        return Response({'message': 'If an account uses that email, a reset link has been sent.'})


class PasswordResetConfirmView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({'message': 'Your password has been changed. You can now log in.'})


class ProfileView(APIView):
    def get(self, request):
        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        return Response({
            'id': request.user.id,
            'username': request.user.username,
            'email': request.user.email,
            'profile': ProfileSerializer(profile).data,
        })

    def patch(self, request):
        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        serializer = ProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class SettingsView(APIView):
    def get(self, request):
        settings, _ = UserSettings.objects.get_or_create(user=request.user)
        return Response(SettingsSerializer(settings).data)

    def patch(self, request):
        settings, _ = UserSettings.objects.get_or_create(user=request.user)
        serializer = SettingsSerializer(settings, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
from core.services.loader import extract_text_from_file
from core.services.indexer import build_chunked_index, build_document_chunks_for_workspace
from core.services.ranker import build_context_from_candidates, hybrid_retrieve_chunks

class WorkspaceListView(APIView):
    def get(self, request):
        workspaces = Workspace.objects.filter(owner=request.user).order_by('-created_at')
        serializer = WorkspaceSerializer(workspaces, many=True)
        return Response(serializer.data)

    def post(self, request):
        serializer = WorkspaceSerializer(data=request.data, context={'request': request})
        if serializer.is_valid():
            serializer.save(owner=request.user)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

class WorkspaceDetailView(APIView):
    def get(self, request, pk):
        try:
            workspace = Workspace.objects.get(pk=pk, owner=request.user)
            return Response(WorkspaceSerializer(workspace).data)
        except Workspace.DoesNotExist:
            return Response({"error": "We couldn't find that notebook."}, status=status.HTTP_404_NOT_FOUND)

    def patch(self, request, pk):
        """Update studied hours or target hours"""
        try:
            workspace = Workspace.objects.get(pk=pk, owner=request.user)
            additional_hours = request.data.get('studied_hours_add', 0)
            if additional_hours:
                try:
                    additional_hours = float(additional_hours)
                except (TypeError, ValueError):
                    additional_hours = None
                # One log is at most a day; this also rejects NaN and infinity.
                if additional_hours is None or not 0 < additional_hours <= MAX_HOURS_PER_LOG:
                    return Response(
                        {"error": "That study time doesn't look right, so it wasn't saved."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                workspace.studied_hours = round(workspace.studied_hours + additional_hours, 4)
                workspace.save()
            return Response(WorkspaceSerializer(workspace).data)
        except Workspace.DoesNotExist:
            return Response({"error": "We couldn't find that notebook."}, status=status.HTTP_404_NOT_FOUND)

    def delete(self, request, pk):
        try:
            workspace = Workspace.objects.get(pk=pk, owner=request.user)
            # Remove physical files
            for doc in workspace.documents.all():
                if doc.file and os.path.isfile(doc.file.path):
                    os.remove(doc.file.path)
            
            workspace.delete()
            
            # Rebuild index
            all_docs = Document.objects.all()
            if all_docs.exists():
                doc_dict = {str(d.id): d.extracted_text for d in all_docs}
                inverted_index, chunk_mapping = build_chunked_index(doc_dict)
            else:
                inverted_index, chunk_mapping = {}, {}

            index_store, _ = IndexStore.objects.get_or_create(id=1)
            index_store.inverted_index = inverted_index
            index_store.chunk_mapping = chunk_mapping
            index_store.save()

            return Response({"message": "Workspace deleted successfully."}, status=status.HTTP_204_NO_CONTENT)
        except Workspace.DoesNotExist:
            return Response({"error": "We couldn't find that notebook."}, status=status.HTTP_404_NOT_FOUND)

class DocumentUploadView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'upload'

    def post(self, request):
        uploaded_file = request.FILES.get('file')
        workspace_id = request.data.get('workspace_id')

        if not uploaded_file:
            return Response({"error": "Please choose a file to upload."}, status=status.HTTP_400_BAD_REQUEST)

        if uploaded_file.size > MAX_UPLOAD_BYTES:
            return Response({"error": "Please choose a file under 10 MB."}, status=status.HTTP_400_BAD_REQUEST)
        if not uploaded_file.name.lower().endswith(ALLOWED_EXTENSIONS):
            return Response({"error": "Only PDF, TXT, Markdown and CSV files are supported."}, status=status.HTTP_400_BAD_REQUEST)

        workspace = owned_workspace(request, workspace_id)
        if not workspace:
            return Response({"error": "We couldn't find that notebook."}, status=status.HTTP_404_NOT_FOUND)

        doc = Document.objects.create(
            workspace=workspace,
            owner=request.user,
            title=uploaded_file.name,
            file=uploaded_file
        )
        doc.extracted_text = extract_text_from_file(doc.file.path)
        if not doc.extracted_text or not doc.extracted_text.strip():
            if doc.file and os.path.isfile(doc.file.path):
                os.remove(doc.file.path)
            doc.delete()
            return Response(
                {
                    "error": (
                        "We couldn't read any text in this document. "
                        "Try a PDF with selectable text, or a TXT or Markdown file."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        doc.save()

        if doc.workspace_id:
            build_document_chunks_for_workspace(doc.workspace_id)

        # Re-index all active documents
        all_docs = Document.objects.all()
        doc_dict = {str(d.id): d.extracted_text for d in all_docs}
        inverted_index, chunk_mapping = build_chunked_index(doc_dict)

        index_store, _ = IndexStore.objects.get_or_create(id=1)
        index_store.inverted_index = inverted_index
        index_store.chunk_mapping = chunk_mapping
        index_store.save()

        return Response({"message": "Document uploaded and indexed successfully.", "doc_id": doc.id}, status=status.HTTP_201_CREATED)

class DocumentDeleteView(APIView):
    def delete(self, request, pk):
        try:
            doc = Document.objects.get(pk=pk, owner=request.user, workspace__owner=request.user)
            if doc.file and os.path.isfile(doc.file.path):
                os.remove(doc.file.path)
            doc.delete()

            # Rebuild index
            all_docs = Document.objects.all()
            if all_docs.exists():
                doc_dict = {str(d.id): d.extracted_text for d in all_docs}
                inverted_index, chunk_mapping = build_chunked_index(doc_dict)
            else:
                inverted_index, chunk_mapping = {}, {}

            index_store, _ = IndexStore.objects.get_or_create(id=1)
            index_store.inverted_index = inverted_index
            index_store.chunk_mapping = chunk_mapping
            index_store.save()

            return Response({"message": "Document deleted."}, status=status.HTTP_204_NO_CONTENT)
        except Document.DoesNotExist:
            return Response({"error": "Document not found."}, status=status.HTTP_404_NOT_FOUND)
class AIQueryView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'ai'

    def post(self, request):
        query = request.data.get('query')
        selected_doc_ids = request.data.get('document_ids', [])
        workspace_id = request.data.get('workspace_id')

        mode = request.data.get('mode', 'fast')

        if not query:
            return Response({"error": "Please type a question first."}, status=status.HTTP_400_BAD_REQUEST)

        if not workspace_id:
            return Response({"error": "Please open a notebook and try again."}, status=status.HTTP_400_BAD_REQUEST)

        workspace = owned_workspace(request, workspace_id)
        if not workspace:
            return Response({"error": "We couldn't find that notebook."}, status=status.HTTP_404_NOT_FOUND)

        docs = Document.objects.filter(workspace=workspace, owner=request.user)

        if selected_doc_ids:
            try:
                selected_doc_ids = [int(doc_id) for doc_id in selected_doc_ids]
            except (TypeError, ValueError):
                return Response(
                    {"error": "Something went wrong with your document selection. Please reselect and try again."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            scoped_docs = docs.filter(id__in=selected_doc_ids)
            if scoped_docs.count() != len(set(selected_doc_ids)):
                return Response(
                    {"error": "Some selected documents are not in this notebook. Please reselect and try again."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            docs = scoped_docs

        doc_dict = {str(d.id): d.extracted_text for d in docs}

        if not doc_dict:
            return Response(
                {"ai_response": "Please upload and select at least one document to chat with."},
                status=status.HTTP_200_OK,
            )

        build_document_chunks_for_workspace(workspace_id)

        candidates = hybrid_retrieve_chunks(
            query=query,
            workspace_id=workspace.id,
            document_ids=selected_doc_ids or None,
            owner_id=request.user.id,
            limit=5,
        )

        if candidates:
            retrieval_context = build_context_from_candidates(candidates)
            context = retrieval_context['context']
            source_metadata = retrieval_context['sources']
        else:
            context = "\n---\n".join(list(doc_dict.values())[:2])[:2500]
            source_metadata = []

        ai_response = query_hosted_llm(query, context, mode=mode)

        if ai_response not in UNSAVED_REPLIES:
            save_chat(
                request, workspace,
                ('user', {'content': query}),
                ('ai', {'content': ai_response, 'sources': source_metadata}),
            )

        return Response({
            "query": query,
            "ai_response": ai_response,
            "sources": source_metadata,
        })


class QuizView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'ai'

    def post(self, request):
        difficulty = request.data.get('difficulty', 'medium')
        if difficulty not in DIFFICULTY_GUIDES:
            return Response({"error": "Please choose easy, medium or hard."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            workspace_id = int(request.data.get('workspace_id'))
            count = int(request.data.get('count', 5))
            document_ids = {int(doc_id) for doc_id in request.data.get('document_ids') or []}
        except (TypeError, ValueError):
            return Response({"error": "Something went wrong setting up your quiz. Please try again."}, status=status.HTTP_400_BAD_REQUEST)

        if not 1 <= count <= 10:
            return Response({"error": "Please choose between 1 and 10 questions."}, status=status.HTTP_400_BAD_REQUEST)

        workspace = owned_workspace(request, workspace_id)
        if not workspace:
            return Response({"error": "We couldn't find that notebook."}, status=status.HTTP_404_NOT_FOUND)

        if not document_ids:
            return Response({"error": "Select at least one document."}, status=status.HTTP_400_BAD_REQUEST)

        documents = list(Document.objects.filter(workspace=workspace, owner=request.user, id__in=document_ids))
        if len(documents) != len(document_ids):
            return Response(
                {"error": "Some selected documents are not in this notebook. Please reselect and try again."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            questions = generate_quiz(documents, difficulty, count)
        except QuizError as error:
            return Response({"error": str(error)}, status=status.HTTP_502_BAD_GATEWAY)

        hide_answers = request.data.get('hide_answers', True) is not False
        save_chat(request, workspace, ('ai', {
            'quiz': {'difficulty': difficulty, 'hideAnswers': hide_answers, 'questions': questions},
        }))
        return Response({"difficulty": difficulty, "questions": questions})


class QuizFeedbackView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'ai'

    def post(self, request):
        serializer = QuizFeedbackSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            feedback = generate_feedback(
                serializer.validated_data['difficulty'],
                [dict(item) for item in serializer.validated_data['results']],
            )
        except QuizError as error:
            return Response({"error": str(error)}, status=status.HTTP_502_BAD_GATEWAY)
        return Response(feedback)


class FlashcardView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'ai'

    def post(self, request):
        try:
            workspace_id = int(request.data.get('workspace_id'))
            count = int(request.data.get('count', 10))
            document_ids = {int(doc_id) for doc_id in request.data.get('document_ids') or []}
        except (TypeError, ValueError):
            return Response({"error": "Something went wrong setting up your flashcards. Please try again."}, status=status.HTTP_400_BAD_REQUEST)

        if not 1 <= count <= 20:
            return Response({"error": "Please choose between 1 and 20 flashcards."}, status=status.HTTP_400_BAD_REQUEST)

        workspace = owned_workspace(request, workspace_id)
        if not workspace:
            return Response({"error": "We couldn't find that notebook."}, status=status.HTTP_404_NOT_FOUND)

        if not document_ids:
            return Response({"error": "Select at least one document."}, status=status.HTTP_400_BAD_REQUEST)

        documents = list(Document.objects.filter(workspace=workspace, owner=request.user, id__in=document_ids))
        if len(documents) != len(document_ids):
            return Response(
                {"error": "Some selected documents are not in this notebook. Please reselect and try again."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            cards = generate_flashcards(documents, count)
        except QuizError as error:
            return Response({"error": str(error)}, status=status.HTTP_502_BAD_GATEWAY)

        save_chat(request, workspace, ('ai', {'flashcards': {'cards': cards}}))
        return Response({"cards": cards})


class DocumentDownloadView(APIView):
    def get(self, request, pk):
        try:
            document = Document.objects.get(pk=pk, owner=request.user, workspace__owner=request.user)
        except Document.DoesNotExist:
            return Response({"error": "Document not found."}, status=status.HTTP_404_NOT_FOUND)

        if not document.file or not os.path.isfile(document.file.path):
            return Response({"error": "Document file not found."}, status=status.HTTP_404_NOT_FOUND)
        return FileResponse(document.file.open('rb'), as_attachment=True, filename=document.title)
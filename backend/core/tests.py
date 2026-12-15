import json
import unittest
import os
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

import requests
from django.contrib.auth.models import User
from django.core import mail
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from core.models import Document, DocumentChunk, Workspace
from core.services.ai_service import EMBEDDING_MODEL, generate_embedding, query_hosted_llm
from core.services.indexer import build_document_chunks_for_workspace
from core.models import ChatMessage
from core.services.flashcards import validate_cards
from core.services.quiz import validate_questions
from core.services.ranker import build_context_from_candidates, hybrid_retrieve_chunks

# Tests must never call the real API with the key from .env.
os.environ.pop("GEMINI_API_KEY", None)


def stored_vector(chunk):
    """The embedding where this database keeps it: the vector column on PostgreSQL, JSON elsewhere."""
    return list(chunk.embedding_vector) if connection.vendor == "postgresql" else chunk.embedding


class RAGScopeTests(TestCase):
    def setUp(self):
        self.workspace_a = Workspace.objects.create(
            name="Workspace A",
            description="Alpha",
        )
        self.workspace_b = Workspace.objects.create(
            name="Workspace B",
            description="Beta",
        )

        self.document_a = Document.objects.create(
            workspace=self.workspace_a,
            title="Alpha Notes",
            extracted_text="Alpha beta gamma delta and study patterns.",
        )
        self.document_b = Document.objects.create(
            workspace=self.workspace_b,
            title="Beta Notes",
            extracted_text="Omega beta theta and practice routines.",
        )

    def test_chunk_generation_scope_is_workspace_safe(self):
        chunks = build_document_chunks_for_workspace(self.workspace_a.id)

        self.assertTrue(chunks.exists())
        self.assertTrue(all(chunk.workspace_id == self.workspace_a.id for chunk in chunks))
        self.assertFalse(any(chunk.document_id == self.document_b.id for chunk in chunks))

        chunk_text = " ".join(chunk.content.lower() for chunk in chunks)
        self.assertIn("alpha", chunk_text)
        self.assertNotIn("omega", chunk_text)

    def test_documentchunk_model_tracks_metadata(self):
        chunk = DocumentChunk.objects.create(
            workspace=self.workspace_a,
            document=self.document_a,
            content="Alpha concept summary",
            chunk_index=0,
            section="Overview",
            subsection="Key ideas",
            page_number=3,
        )

        self.assertEqual(chunk.document_id, self.document_a.id)
        self.assertEqual(chunk.workspace_id, self.workspace_a.id)
        self.assertEqual(chunk.section, "Overview")
        self.assertEqual(chunk.page_number, 3)

    def test_hybrid_retrieval_uses_vector_similarity_and_workspace_scope(self):
        chunk_a = DocumentChunk.objects.create(
            workspace=self.workspace_a,
            document=self.document_a,
            content="Alpha study patterns improve learning retention.",
            chunk_index=0,
            section="Overview",
            embedding=[0.9, 0.1, 0.8],
        )
        chunk_b = DocumentChunk.objects.create(
            workspace=self.workspace_a,
            document=self.document_a,
            content="Omega practice is unrelated to alpha concepts.",
            chunk_index=1,
            section="Extra",
            embedding=[0.1, 0.9, 0.2],
        )
        DocumentChunk.objects.create(
            workspace=self.workspace_b,
            document=self.document_b,
            content="Omega study patterns help with unrelated tasks.",
            chunk_index=0,
            section="Other",
            embedding=[0.2, 0.8, 0.9],
        )

        results = hybrid_retrieve_chunks(
            query="alpha learning retention",
            workspace_id=self.workspace_a.id,
            document_ids=[self.document_a.id],
            limit=2,
        )

        self.assertTrue(results)
        self.assertEqual(results[0]["chunk_id"], chunk_a.id)
        self.assertNotIn(self.workspace_b.id, {item["workspace_id"] for item in results})

    def test_context_builder_collects_source_metadata(self):
        candidates = [
            {
                "chunk_id": 1,
                "document_id": self.document_a.id,
                "workspace_id": self.workspace_a.id,
                "content": "Alpha study patterns improve retention.",
                "section": "Overview",
                "subsection": "Key ideas",
                "page_number": 3,
                "score": 0.91,
            }
        ]

        result = build_context_from_candidates(candidates)

        self.assertIn("Alpha study patterns improve retention.", result["context"])
        self.assertEqual(result["sources"][0]["document_id"], self.document_a.id)
        self.assertEqual(result["sources"][0]["section"], "Overview")
        self.assertEqual(result["sources"][0]["page_number"], 3)

    def test_generate_embedding_uses_gemini_provider_when_available(self):
        values = [0.1] * 768
        with patch("core.services.ai_service.requests.post") as mock_post:
            mock_post.return_value.status_code = 200
            mock_post.return_value.json.return_value = {"embedding": {"values": values}}

            with patch.dict("os.environ", {"GEMINI_API_KEY": "demo-key"}):
                result = generate_embedding("alpha learning retention")

        self.assertEqual(result, values)
        self.assertNotIn("demo-key", mock_post.call_args.args[0])

    @patch("core.services.indexer.generate_embedding", return_value=None)
    def test_failed_embedding_is_not_replaced_and_is_retried(self, mock_embedding):
        chunk = build_document_chunks_for_workspace(self.workspace_a.id).first()

        self.assertIsNone(chunk.embedding_vector)
        self.assertEqual((chunk.embedding, chunk.embedding_model), ([], ""))

        mock_embedding.return_value = [0.2] * 768
        chunk = build_document_chunks_for_workspace(self.workspace_a.id).first()

        self.assertEqual(chunk.embedding_model, EMBEDDING_MODEL)

    @patch("core.services.indexer.generate_embedding", return_value=[0.3] * 768)
    def test_chunk_from_another_model_is_reembedded(self, mock_embedding):
        build_document_chunks_for_workspace(self.workspace_a.id)
        DocumentChunk.objects.update(embedding_model="old-model")
        mock_embedding.return_value = [0.7] * 768

        chunk = build_document_chunks_for_workspace(self.workspace_a.id).first()

        self.assertAlmostEqual(stored_vector(chunk)[0], 0.7, places=5)
        if connection.vendor == "postgresql":
            self.assertEqual(chunk.embedding, [], "PostgreSQL should not store a second JSON copy")

    @patch("core.services.indexer.generate_embedding")
    def test_changed_document_content_regenerates_embedding(self, mock_embedding):
        mock_embedding.return_value = [0.4, 0.5, 0.6] + [0.0] * 765
        document = self.document_a
        document.extracted_text = "Updated semantic content for this document."
        document.save(update_fields=["extracted_text"])

        chunks = build_document_chunks_for_workspace(self.workspace_a.id)

        self.assertEqual(chunks.first().content, document.extracted_text)
        self.assertEqual([round(value, 4) for value in stored_vector(chunks.first())[:3]], [0.4, 0.5, 0.6])
        self.assertEqual(len(stored_vector(chunks.first())), 768)
        self.assertTrue(mock_embedding.called)


class AuthenticationAuthorizationTests(TestCase):
    def setUp(self):
        self.user_a = User.objects.create_user(username="alice", password="strong-password-1")
        self.user_b = User.objects.create_user(username="bob", password="strong-password-2")
        self.workspace_a = Workspace.objects.create(name="Alice Workspace", owner=self.user_a)
        self.workspace_b = Workspace.objects.create(name="Bob Workspace", owner=self.user_b)
        self.document_a = Document.objects.create(
            workspace=self.workspace_a,
            owner=self.user_a,
            title="Alice Notes",
            extracted_text="Private Alice material.",
        )
        self.document_b = Document.objects.create(
            workspace=self.workspace_b,
            owner=self.user_b,
            title="Bob Notes",
            extracted_text="Private Bob material.",
        )
        self.client = APIClient()

    def test_registration_creates_auth_token_profile_and_settings(self):
        response = self.client.post(
            "/api/auth/register/",
            {
                "username": "new-user",
                "email": "new@example.com",
                "password": "strong-password-3",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        created_user = User.objects.get(username="new-user")
        self.assertTrue(created_user.check_password("strong-password-3"))
        self.assertTrue(hasattr(created_user, "profile"))
        self.assertTrue(hasattr(created_user, "settings"))
        self.assertTrue(response.data["token"])

        login = self.client.post(
            "/api/auth/login/",
            {"username": "new-user", "password": "strong-password-3"},
            format="json",
        )

        self.assertEqual(login.status_code, 200)
        self.assertTrue(login.data["token"])

    def test_unauthenticated_requests_are_rejected(self):
        response = self.client.get("/api/workspaces/")

        self.assertEqual(response.status_code, 401)

    def test_workspace_listing_and_detail_are_owner_scoped(self):
        self.client.force_authenticate(user=self.user_a)

        listing = self.client.get("/api/workspaces/")
        detail = self.client.get(f"/api/workspaces/{self.workspace_b.id}/")

        self.assertEqual(listing.status_code, 200)
        self.assertEqual([item["id"] for item in listing.data], [self.workspace_a.id])
        self.assertEqual(detail.status_code, 404)

    def test_document_download_and_delete_reject_another_users_document(self):
        self.client.force_authenticate(user=self.user_a)

        download = self.client.get(f"/api/documents/{self.document_b.id}/download/")
        delete = self.client.delete(f"/api/documents/{self.document_b.id}/")

        self.assertEqual(download.status_code, 404)
        self.assertEqual(delete.status_code, 404)
        self.assertTrue(Document.objects.filter(pk=self.document_b.id).exists())

    def test_rag_rejects_cross_user_workspace_and_document_ids(self):
        self.client.force_authenticate(user=self.user_a)

        foreign_workspace = self.client.post(
            "/api/ai-query/",
            {"workspace_id": self.workspace_b.id, "document_ids": [self.document_b.id], "query": "private"},
            format="json",
        )
        foreign_document = self.client.post(
            "/api/ai-query/",
            {"workspace_id": self.workspace_a.id, "document_ids": [self.document_b.id], "query": "private"},
            format="json",
        )

        self.assertEqual(foreign_workspace.status_code, 404)
        self.assertEqual(foreign_document.status_code, 400)

    def test_unowned_legacy_content_remains_inaccessible(self):
        legacy_workspace = Workspace.objects.create(name="Legacy Workspace")
        legacy_document = Document.objects.create(
            workspace=legacy_workspace,
            title="Legacy Private Notes",
            extracted_text="Legacy private material.",
        )
        self.client.force_authenticate(user=self.user_a)

        listing = self.client.get("/api/workspaces/")
        workspace_detail = self.client.get(f"/api/workspaces/{legacy_workspace.id}/")
        document_download = self.client.get(f"/api/documents/{legacy_document.id}/download/")
        rag_query = self.client.post(
            "/api/ai-query/",
            {"workspace_id": legacy_workspace.id, "document_ids": [legacy_document.id], "query": "private"},
            format="json",
        )

        self.assertNotIn(legacy_workspace.id, [item["id"] for item in listing.data])
        self.assertEqual(workspace_detail.status_code, 404)
        self.assertEqual(document_download.status_code, 404)
        self.assertEqual(rag_query.status_code, 404)

    @patch("core.views.extract_text_from_file", return_value="")
    def test_upload_rejects_documents_without_extractable_text(self, mock_extractor):
        self.client.force_authenticate(user=self.user_a)
        upload = SimpleUploadedFile("scanned.pdf", b"not a readable text document", content_type="application/pdf")

        response = self.client.post(
            "/api/upload/",
            {"workspace_id": self.workspace_a.id, "file": upload},
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("couldn't read any text", response.data["error"])
        self.assertFalse(Document.objects.filter(title="scanned.pdf").exists())
        mock_extractor.assert_called_once()


class AuthTests(TestCase):
    def setUp(self):
        cache.clear()  # resets the password reset rate limit
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="learner", email="learner@example.com", password="Old-passphrase-42"
        )

    def request_reset(self, email):
        return self.client.post("/api/auth/password-reset/", {"email": email}, format="json")

    def reset_link_params(self):
        self.request_reset("learner@example.com")
        link = next(line for line in mail.outbox[-1].body.splitlines() if line.startswith("http"))
        query = parse_qs(urlparse(link).query)
        return {"uid": query["uid"][0], "token": query["token"][0]}

    def confirm(self, params, password):
        return self.client.post(
            "/api/auth/password-reset/confirm/", {**params, "password": password}, format="json"
        )

    def test_duplicate_username_is_rejected_with_message(self):
        response = self.client.post(
            "/api/auth/register/", {"username": "Learner", "password": "Another-pass-42"}, format="json"
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["username"], ["That username is already taken."])

    def test_a_failed_send_gets_the_same_reply_as_a_successful_one(self):
        with patch("core.views.send_mail", side_effect=OSError("smtp down")), self.assertLogs("core.views", "ERROR"):
            failed = self.request_reset("learner@example.com")
        unknown = self.request_reset("nobody@example.com")

        self.assertEqual(failed.status_code, 200)
        self.assertEqual(failed.json(), unknown.json())

    def test_unknown_email_gets_same_reply_and_no_mail(self):
        unknown = self.request_reset("nobody@example.com")
        self.assertEqual(len(mail.outbox), 0)
        known = self.request_reset("learner@example.com")

        self.assertEqual(unknown.status_code, 200)
        self.assertEqual(unknown.json(), known.json())
        self.assertEqual(len(mail.outbox), 1)

    def test_reset_changes_password_revokes_token_and_is_single_use(self):
        Token.objects.create(user=self.user)
        params = self.reset_link_params()

        response = self.confirm(params, "New-passphrase-42")

        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("New-passphrase-42"))
        self.assertFalse(Token.objects.filter(user=self.user).exists())
        self.assertEqual(self.confirm(params, "Third-passphrase-42").status_code, 400)

    def test_bad_token_and_weak_password_are_rejected(self):
        params = self.reset_link_params()

        self.assertEqual(self.confirm({**params, "token": "wrong"}, "New-passphrase-42").status_code, 400)
        self.assertIn("password", self.confirm(params, "password").json())
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("Old-passphrase-42"))

    def test_reset_requests_are_rate_limited(self):
        statuses = [self.request_reset("nobody@example.com").status_code for _ in range(6)]

        self.assertEqual(statuses[-1], 429)


class GeminiFailoverTests(TestCase):
    def generate(self, outcomes):
        # Fixed settings so the model order does not depend on the local .env.
        env = {"GEMINI_API_KEY": "test-key", "LLM_AUTO_MODEL": "true"}
        with patch.dict("os.environ", env):
            with patch("core.services.ai_service._available_models", return_value=["model-a", "model-b"]):
                with patch("core.services.ai_service.requests.post", side_effect=outcomes) as post:
                    return query_hosted_llm("Question", "Context"), post

    def test_timeout_moves_on_to_next_model(self):
        ok = Mock(status_code=200)
        ok.json.return_value = {"candidates": [{"content": {"parts": [{"text": "Answer"}]}}]}

        answer, post = self.generate([requests.exceptions.Timeout(), ok])

        self.assertEqual(answer, "Answer")
        self.assertIn("model-b", post.call_args.args[0])

    def test_all_models_timing_out_returns_readable_error(self):
        answer, _ = self.generate(requests.exceptions.Timeout())

        self.assertEqual(answer, "The study assistant is unavailable right now. Please try again later.")

class QuizTests(TestCase):
    TEXT = "The Calvin cycle takes place in the stroma of the chloroplast."

    def setUp(self):
        self.user = User.objects.create_user(username="quizzer", password="strong-password-9")
        self.workspace = Workspace.objects.create(name="Biology", owner=self.user)
        self.document = Document.objects.create(
            workspace=self.workspace, owner=self.user, title="Plants", extracted_text=self.TEXT
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def item(self, **changes):
        return {
            "question": "Where does the Calvin cycle take place?",
            "options": ["Stroma", "Nucleus", "Ribosome", "Cell wall"],
            "answer_index": 0,
            "explanation": "It happens in the stroma.",
            "evidence": "takes place in the stroma",
            **changes,
        }

    def post(self, **changes):
        body = {"workspace_id": self.workspace.id, "document_ids": [self.document.id], "difficulty": "hard", "count": 1}
        return self.client.post("/api/quiz/", {**body, **changes}, format="json")

    def test_ungrounded_and_malformed_questions_are_dropped(self):
        items = [
            self.item(evidence="Mitochondria are the powerhouse of the cell"),
            self.item(options=["Stroma", "Nucleus"]),
            self.item(answer_index=4),
            self.item(),
        ]

        questions = validate_questions(items, [("Plants", self.TEXT)])

        self.assertEqual(len(questions), 1)
        self.assertEqual(questions[0]["options"][questions[0]["answer_index"]], "Stroma")
        self.assertEqual(questions[0]["source"], "Plants")

    def test_quiz_uses_difficulty_and_falls_back_to_second_model(self):
        ok = Mock(status_code=200)
        ok.json.return_value = {"candidates": [{"content": {"parts": [{"text": json.dumps([self.item()])}]}}]}

        with patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}), \
                patch("core.services.quiz.requests.post", side_effect=[requests.exceptions.Timeout(), ok]) as post:
            response = self.post()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["questions"]), 1)
        self.assertEqual(post.call_count, 2)
        self.assertIn("hard questions", post.call_args.kwargs["json"]["contents"][0]["parts"][0]["text"])
        self.assertNotIn("test-key", post.call_args.args[0])

    def test_invalid_requests_and_other_users_documents_are_rejected(self):
        other = User.objects.create_user(username="other", password="strong-password-8")
        foreign = Document.objects.create(
            workspace=Workspace.objects.create(name="Other", owner=other),
            owner=other, title="Private", extracted_text="Private material.",
        )

        self.assertEqual(self.post(difficulty="extreme").status_code, 400)
        self.assertEqual(self.post(document_ids=[]).status_code, 400)
        self.assertEqual(self.post(document_ids=[foreign.id]).status_code, 400)

    def feedback(self, reply):
        ok = Mock(status_code=200)
        ok.json.return_value = {"candidates": [{"content": {"parts": [{"text": json.dumps(reply)}]}}]}
        result = {"question": "Where?", "your_answer": "Nucleus", "correct_answer": "Stroma", "explanation": "Stroma."}
        with patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}):
            with patch("core.services.quiz.requests.post", return_value=ok) as post:
                response = self.client.post(
                    "/api/quiz/feedback/", {"difficulty": "easy", "results": [result]}, format="json"
                )
        return response, post

    def test_feedback_is_built_from_the_students_answers(self):
        reply = {"summary": "Review cell parts.", "strengths": [], "weak_points": ["Stroma"], "next_steps": ["Reread"]}

        response, post = self.feedback(reply)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), reply)
        sent = post.call_args.kwargs["json"]["contents"][0]["parts"][0]["text"]
        self.assertIn("Score: 0 out of 1", sent)
        self.assertIn("Nucleus", sent)

    def test_unusable_feedback_and_empty_results_are_errors(self):
        response, _ = self.feedback({"summary": ""})
        empty = self.client.post("/api/quiz/feedback/", {"difficulty": "easy", "results": []}, format="json")

        self.assertEqual(response.status_code, 502)
        self.assertEqual(empty.status_code, 400)


class FlashcardTests(TestCase):
    TEXT = "The Calvin cycle takes place in the stroma of the chloroplast."

    def setUp(self):
        self.user = User.objects.create_user(username="carder", password="strong-password-7")
        self.workspace = Workspace.objects.create(name="Biology", owner=self.user)
        self.document = Document.objects.create(
            workspace=self.workspace, owner=self.user, title="Plants", extracted_text=self.TEXT
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def card(self, **changes):
        return {
            "front": "Where does the Calvin cycle take place?",
            "back": "In the stroma of the chloroplast.",
            "evidence": "takes place in the stroma",
            **changes,
        }

    def post(self, **changes):
        body = {"workspace_id": self.workspace.id, "document_ids": [self.document.id], "count": 1}
        return self.client.post("/api/flashcards/", {**body, **changes}, format="json")

    def test_ungrounded_blank_and_duplicate_cards_are_dropped(self):
        items = [
            self.card(evidence="Mitochondria are the powerhouse of the cell"),
            self.card(back=" "),
            self.card(),
            self.card(back="Duplicate front."),
        ]

        cards = validate_cards(items, [("Plants", self.TEXT)])

        self.assertEqual(len(cards), 1)
        self.assertEqual(cards[0]["source"], "Plants")

    def test_cards_are_generated_and_fall_back_to_second_model(self):
        ok = Mock(status_code=200)
        ok.json.return_value = {"candidates": [{"content": {"parts": [{"text": json.dumps([self.card()])}]}}]}

        with patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}),                 patch("core.services.quiz.requests.post", side_effect=[requests.exceptions.Timeout(), ok]) as post:
            response = self.post()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["cards"][0]["front"], "Where does the Calvin cycle take place?")
        self.assertEqual(post.call_count, 2)
        self.assertNotIn("test-key", post.call_args.args[0])

    def test_invalid_requests_and_other_users_documents_are_rejected(self):
        other = User.objects.create_user(username="other-carder", password="strong-password-6")
        foreign = Document.objects.create(
            workspace=Workspace.objects.create(name="Other", owner=other),
            owner=other, title="Private", extracted_text="Private material.",
        )

        self.assertEqual(self.post(count=50).status_code, 400)
        self.assertEqual(self.post(document_ids=[]).status_code, 400)
        self.assertEqual(self.post(document_ids=[foreign.id]).status_code, 400)

    def test_unusable_replies_are_a_friendly_error(self):
        ok = Mock(status_code=200)
        ok.json.return_value = {"candidates": [{"content": {"parts": [{"text": "[]"}]}}]}

        with patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}),                 patch("core.services.quiz.requests.post", return_value=ok):
            response = self.post()

        self.assertEqual(response.status_code, 502)
        self.assertNotIn("Gemini", response.json()["error"])


class ChatHistoryTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="historian", password="strong-password-5")
        self.workspace = Workspace.objects.create(name="History", owner=self.user)
        self.document = Document.objects.create(
            workspace=self.workspace, owner=self.user, title="Notes", extracted_text="The mitochondria make ATP."
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.url = f"/api/workspaces/{self.workspace.id}/messages/"

    def ask(self, answer):
        with patch("core.views.query_hosted_llm", return_value=answer), \
                patch("core.views.build_document_chunks_for_workspace"), \
                patch("core.views.hybrid_retrieve_chunks", return_value=[]):
            return self.client.post("/api/ai-query/", {
                "query": "What makes ATP?", "workspace_id": self.workspace.id,
                "document_ids": [self.document.id],
            }, format="json")

    def test_questions_and_answers_are_kept_in_order(self):
        self.ask("The mitochondria.")

        history = self.client.get(self.url).json()

        self.assertEqual([item["role"] for item in history], ["user", "ai"])
        self.assertEqual(history[0]["content"], "What makes ATP?")
        self.assertEqual(history[1]["content"], "The mitochondria.")

    def test_failed_answers_are_not_kept(self):
        self.ask("The study assistant is unavailable right now. Please try again later.")

        self.assertEqual(self.client.get(self.url).json(), [])

    def test_quiz_and_flashcard_decks_are_kept(self):
        quiz = {"candidates": [{"content": {"parts": [{"text": json.dumps([{
            "question": "What makes ATP?", "options": ["Mitochondria", "Nucleus", "Ribosome", "Wall"],
            "answer_index": 0, "explanation": "Mitochondria.", "evidence": "The mitochondria make ATP",
        }])}]}}]}
        cards = {"candidates": [{"content": {"parts": [{"text": json.dumps([{
            "front": "What makes ATP?", "back": "Mitochondria.", "evidence": "The mitochondria make ATP",
        }])}]}}]}
        ok = Mock(status_code=200)
        ok.json.side_effect = [quiz, cards]

        with patch.dict("os.environ", {"GEMINI_API_KEY": "test-key"}), \
                patch("core.services.quiz.requests.post", return_value=ok):
            body = {"workspace_id": self.workspace.id, "document_ids": [self.document.id], "count": 1}
            self.client.post("/api/quiz/", {**body, "difficulty": "easy", "hide_answers": False}, format="json")
            self.client.post("/api/flashcards/", body, format="json")

        history = self.client.get(self.url).json()

        self.assertFalse(history[0]["quiz"]["hideAnswers"])
        self.assertEqual(len(history[0]["quiz"]["questions"]), 1)
        self.assertEqual(history[1]["flashcards"]["cards"][0]["back"], "Mitochondria.")

    def test_history_is_private_and_can_be_cleared(self):
        self.ask("The mitochondria.")
        other = User.objects.create_user(username="snoop", password="strong-password-4")
        snoop = APIClient()
        snoop.force_authenticate(other)

        self.assertEqual(snoop.get(self.url).status_code, 404)
        self.assertEqual(snoop.delete(self.url).status_code, 404)
        self.assertEqual(ChatMessage.objects.count(), 2)

        self.assertEqual(self.client.delete(self.url).status_code, 204)
        self.assertEqual(self.client.get(self.url).json(), [])


class StudyHoursTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username="studier", password="strong-password-3")
        self.workspace = Workspace.objects.create(name="Hours", owner=self.user)
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.url = f"/api/workspaces/{self.workspace.id}/"

    def log(self, hours):
        return self.client.patch(self.url, {"studied_hours_add": hours}, format="json")

    def test_logged_time_adds_up_and_never_changes_the_target(self):
        self.log(0.4167)
        response = self.log(0.4167)

        self.assertEqual(response.status_code, 200)
        self.assertAlmostEqual(response.json()["studied_hours"], 0.8334, places=4)
        self.assertEqual(response.json()["target_hours"], 10)

    def test_nonsense_amounts_are_rejected(self):
        for bad in ["abc", -1, -5, 25, "nan", "inf"]:
            self.assertEqual(self.log(bad).status_code, 400, bad)

        self.workspace.refresh_from_db()
        self.assertEqual(self.workspace.studied_hours, 0)


def one_hot(position, size=768):
    vector = [0.0] * size
    vector[position] = 1.0
    return vector


@unittest.skipUnless(connection.vendor == "postgresql", "pgvector search needs PostgreSQL")
class VectorSearchTests(TestCase):
    """Retrieval ranks by pgvector distance in the database."""

    def setUp(self):
        self.user = User.objects.create_user(username="vector-user", password="strong-password-2")
        self.workspace = Workspace.objects.create(name="Vectors", owner=self.user)
        self.document = Document.objects.create(
            workspace=self.workspace, owner=self.user, title="Vectors", extracted_text="x"
        )

    def chunk(self, index, position, content=None, **extra):
        defaults = dict(
            workspace=self.workspace, document=self.document, chunk_index=index,
            content=content or f"passage number {index}",
            embedding_vector=one_hot(position), embedding_model=EMBEDDING_MODEL,
        )
        return DocumentChunk.objects.create(**{**defaults, **extra})

    def search(self, query_vector, query="zzz", **kwargs):
        with patch("core.services.ranker.generate_embedding", return_value=query_vector):
            return hybrid_retrieve_chunks(query, workspace_id=self.workspace.id, **kwargs)

    def test_nearest_vector_ranks_first(self):
        self.chunk(0, 10)
        wanted = self.chunk(1, 20)
        self.chunk(2, 30)

        results = self.search(one_hot(20))

        self.assertEqual(results[0]["chunk_id"], wanted.id)
        self.assertAlmostEqual(results[0]["vector_score"], 1.0, places=4)

    def test_other_notebooks_and_owners_are_never_returned(self):
        mine = self.chunk(0, 5)
        other_user = User.objects.create_user(username="other-vector", password="strong-password-1")
        other_workspace = Workspace.objects.create(name="Elsewhere", owner=other_user)
        other_document = Document.objects.create(
            workspace=other_workspace, owner=other_user, title="Theirs", extracted_text="x"
        )
        DocumentChunk.objects.create(
            workspace=other_workspace, document=other_document, chunk_index=0, content="theirs",
            embedding_vector=one_hot(5), embedding_model=EMBEDDING_MODEL,
        )

        results = self.search(one_hot(5), owner_id=self.user.id)

        self.assertEqual([item["chunk_id"] for item in results], [mine.id])

    def test_the_json_copy_is_not_loaded_or_returned(self):
        self.chunk(0, 1)

        with CaptureQueriesContext(connection) as queries:
            results = self.search(one_hot(1))

        self.assertNotIn("embedding", results[0])
        self.assertTrue(all('"embedding"' not in q["sql"].replace('"embedding_', "") for q in queries))

    def test_the_database_orders_by_distance_with_a_limit(self):
        self.chunk(0, 1)

        with CaptureQueriesContext(connection) as queries:
            self.search(one_hot(1))

        nearest = [q["sql"] for q in queries if "<=>" in q["sql"] and "ORDER BY" in q["sql"]]
        self.assertTrue(nearest, "no ORDER BY distance query was run")
        self.assertIn("LIMIT 50", nearest[0])

    def test_only_the_nearest_candidates_are_scored(self):
        for index in range(60):
            self.chunk(index, index)

        results = self.search(one_hot(7), limit=60)

        self.assertEqual(len(results), 50)
        self.assertEqual(results[0]["vector_score"], 1.0)

    def test_a_chunk_without_a_vector_is_still_found_by_keywords(self):
        self.chunk(0, 3)
        keyword_only = self.chunk(
            1, 4, content="Mitochondria produce energy for the cell.", embedding_vector=None, embedding_model=""
        )

        results = self.search(one_hot(3), query="mitochondria energy")

        self.assertIn(keyword_only.id, [item["chunk_id"] for item in results])

    def test_filler_words_alone_do_not_match_everything(self):
        self.chunk(0, 8, content="The cat is on the mat.")
        self.chunk(1, 9, content="Photosynthesis happens in leaves.")

        results = self.search(one_hot(9), query="what is the")

        self.assertEqual(results[0]["keyword_score"], 0.0)
        self.assertEqual(results[0]["content"], "Photosynthesis happens in leaves.")


class DeploymentRuleTests(TestCase):
    def setUp(self):
        cache.clear()
        self.alice = User.objects.create_user(username="alice", password="strong-password-1")
        self.bob = User.objects.create_user(username="bob", password="strong-password-2")
        self.client = APIClient()

    def test_notebook_names_are_unique_per_user_only(self):
        Workspace.objects.create(name="Math", owner=self.bob)
        self.client.force_authenticate(user=self.alice)

        first = self.client.post("/api/workspaces/", {"name": "Math"}, format="json")
        second = self.client.post("/api/workspaces/", {"name": "Math"}, format="json")

        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 400)

    def test_repeated_logins_are_rate_limited(self):
        statuses = [
            self.client.post("/api/auth/login/", {"username": "alice", "password": "wrong"}).status_code
            for _ in range(11)
        ]

        self.assertEqual(statuses[-1], 429)
        cache.clear()


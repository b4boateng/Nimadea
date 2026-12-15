from rest_framework import serializers
from rest_framework.authtoken.models import Token
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.encoding import force_str
from django.utils.http import urlsafe_base64_decode
from .models import ChatMessage, Document, UserProfile, UserSettings, Workspace


class RegistrationSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField(required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, min_length=8)

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError('That username is already taken.')
        return value

    def create(self, validated_data):
        user = User.objects.create_user(**validated_data)
        UserProfile.objects.create(user=user)
        UserSettings.objects.create(user=user)
        return user


class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    password = serializers.CharField(write_only=True, min_length=8, trim_whitespace=False)

    def validate(self, attrs):
        invalid_link = serializers.ValidationError(
            {'error': 'This reset link is invalid or has expired. Request a new one.'}
        )
        try:
            user_id = force_str(urlsafe_base64_decode(attrs['uid']))
            user = User.objects.get(pk=user_id, is_active=True)
        except (ValueError, OverflowError, User.DoesNotExist):
            raise invalid_link
        if not default_token_generator.check_token(user, attrs['token']):
            raise invalid_link
        try:
            validate_password(attrs['password'], user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({'password': exc.messages})
        attrs['user'] = user
        return attrs

    def save(self):
        user = self.validated_data['user']
        user.set_password(self.validated_data['password'])
        user.save(update_fields=['password'])
        # Sign out anyone still holding the old API token.
        Token.objects.filter(user=user).delete()
        return user


class ChatMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChatMessage
        fields = ['id', 'role', 'content', 'sources', 'quiz', 'flashcards', 'created_at']


class QuizResultSerializer(serializers.Serializer):
    question = serializers.CharField(max_length=1000)
    your_answer = serializers.CharField(max_length=500)
    correct_answer = serializers.CharField(max_length=500)
    explanation = serializers.CharField(max_length=2000, allow_blank=True)


class QuizFeedbackSerializer(serializers.Serializer):
    difficulty = serializers.ChoiceField(choices=['easy', 'medium', 'hard'])
    results = serializers.ListField(child=QuizResultSerializer(), min_length=1, max_length=10)


class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserProfile
        fields = [
            'display_name',
            'bio',
            'institution',
            'degree_program',
            'year_of_study',
            'country',
        ]


class SettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserSettings
        fields = [
            'timezone',
            'email_notifications',
            'theme',
            'default_ai_mode',
            'explanation_style',
            'answer_length',
            'exam_mode_enabled',
            'prefer_course_material',
            'show_source_references',
            'pomodoro_study_duration',
            'pomodoro_short_break',
            'pomodoro_long_break',
            'pomodoro_sessions_before_long_break',
            'daily_study_target_minutes',
            'study_reminders_enabled',
        ]

class DocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Document
        fields = ['id', 'title', 'uploaded_at']

class WorkspaceSerializer(serializers.ModelSerializer):
    # This nested field automatically populates all documents linked to this workspace
    documents = DocumentSerializer(many=True, read_only=True)

    def validate_name(self, value):
        request = self.context.get('request')
        if request and Workspace.objects.filter(owner=request.user, name=value).exists():
            raise serializers.ValidationError('You already have a notebook with this name.')
        return value

    class Meta:
        model = Workspace
        fields = [
            'id', 
            'name', 
            'description', 
            'target_hours', 
            'studied_hours', 
            'created_at', 
            'documents'
        ]
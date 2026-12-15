from django.db import models
from django.contrib.auth.models import User
from pgvector.django import VectorField


class Workspace(models.Model):
    owner = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='workspaces',
        null=True,
        blank=True,
    )
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, null=True)
    target_hours = models.PositiveIntegerField(default=10)
    studied_hours = models.FloatField(default=0.0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['owner', 'name'], name='unique_workspace_name_per_owner'),
        ]

    def __str__(self):
        return self.name

class UserProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    display_name = models.CharField(max_length=255, blank=True)
    bio = models.TextField(blank=True)
    institution = models.CharField(max_length=255, blank=True)
    degree_program = models.CharField(max_length=255, blank=True)
    year_of_study = models.PositiveSmallIntegerField(null=True, blank=True)
    country = models.CharField(max_length=100, blank=True)


class UserSettings(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='settings')
    timezone = models.CharField(max_length=64, default='UTC')
    email_notifications = models.BooleanField(default=True)
    theme = models.CharField(max_length=16, default='system')
    default_ai_mode = models.CharField(max_length=16, default='fast')
    explanation_style = models.CharField(max_length=32, default='balanced')
    answer_length = models.CharField(max_length=32, default='balanced')
    exam_mode_enabled = models.BooleanField(default=False)
    prefer_course_material = models.BooleanField(default=True)
    show_source_references = models.BooleanField(default=True)
    pomodoro_study_duration = models.PositiveIntegerField(default=25)
    pomodoro_short_break = models.PositiveIntegerField(default=5)
    pomodoro_long_break = models.PositiveIntegerField(default=15)
    pomodoro_sessions_before_long_break = models.PositiveSmallIntegerField(default=4)
    daily_study_target_minutes = models.PositiveIntegerField(default=60)
    study_reminders_enabled = models.BooleanField(default=True)


class Document(models.Model):
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name='documents',
        null=True,
        blank=True,
    )
    title = models.CharField(max_length=255)
    file = models.FileField(upload_to='documents/', blank=True, null=True)
    extracted_text = models.TextField(blank=True, null=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.title

    owner = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='documents',
        null=True,
        blank=True,
    )


class DocumentChunk(models.Model):
    workspace = models.ForeignKey(
        Workspace,
        on_delete=models.CASCADE,
        related_name='chunks',
    )
    document = models.ForeignKey(
        Document,
        on_delete=models.CASCADE,
        related_name='chunks',
    )
    content = models.TextField()
    chunk_index = models.PositiveIntegerField(default=0)
    section = models.CharField(max_length=255, blank=True, default='')
    subsection = models.CharField(max_length=255, blank=True, default='')
    page_number = models.PositiveIntegerField(blank=True, null=True)
    embedding = models.JSONField(default=list, blank=True)
    embedding_vector = VectorField(dimensions=768, null=True, blank=True)
    embedding_model = models.CharField(max_length=100, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=['workspace', 'document', 'chunk_index'],
                name='unique_document_chunk_index',
            )
        ]
        ordering = ['document_id', 'chunk_index']

    def __str__(self):
        return f"{self.document.title} chunk {self.chunk_index}"


class IndexStore(models.Model):
    inverted_index = models.JSONField(default=dict)
    chunk_mapping = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Index Store ({self.updated_at})"


class ChatMessage(models.Model):
    """One entry in a notebook's chat: a message, a quiz or a flashcard deck."""
    ROLES = [('user', 'User'), ('ai', 'AI')]

    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name='chat_messages')
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name='chat_messages')
    role = models.CharField(max_length=8, choices=ROLES)
    content = models.TextField(blank=True, default='')
    sources = models.JSONField(blank=True, null=True)
    quiz = models.JSONField(blank=True, null=True)
    flashcards = models.JSONField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']

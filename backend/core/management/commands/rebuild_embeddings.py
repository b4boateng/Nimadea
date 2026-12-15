from django.core.management.base import BaseCommand, CommandError

from core.models import Workspace
from core.services.ai_service import EMBEDDING_MODEL
from core.services.indexer import build_document_chunks_for_workspace


class Command(BaseCommand):
    help = "Build or rebuild document chunks and their 768-dimensional embeddings."

    def add_arguments(self, parser):
        parser.add_argument("--workspace-id", type=int)

    def handle(self, *args, **options):
        workspace_id = options.get("workspace_id")
        if workspace_id is not None:
            workspace_ids = [workspace_id]
            if not Workspace.objects.filter(pk=workspace_id).exists():
                raise CommandError(f"Workspace {workspace_id} does not exist.")
        else:
            workspace_ids = list(Workspace.objects.values_list("id", flat=True))

        total_chunks = 0
        missing = 0
        for current_workspace_id in workspace_ids:
            chunks = build_document_chunks_for_workspace(current_workspace_id)
            total_chunks += chunks.count()
            missing += chunks.exclude(embedding_model=EMBEDDING_MODEL).count()

        if missing:
            raise CommandError(
                f"{missing} of {total_chunks} chunks still need an embedding. "
                "Check the warning above, then run this command again."
            )

        self.stdout.write(
            self.style.SUCCESS(
                f"Indexed {total_chunks} chunks with {EMBEDDING_MODEL} across {len(workspace_ids)} workspace(s)."
            )
        )
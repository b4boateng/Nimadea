from django.db import connection, transaction

from core.models import Document, DocumentChunk
from core.services.ai_service import EMBEDDING_MODEL, generate_embedding
from .preprocessor import preprocess_text


def chunk_text(text, chunk_size=200, overlap=50):
    """
    Splits a large string into overlapping chunks while preserving as much
    document structure as possible for later retrieval and metadata tracking.
    """
    if not text:
        return []

    words = text.split()
    if not words:
        return []

    step = max(1, chunk_size - overlap)
    chunks = []

    for start in range(0, len(words), step):
        chunk = " ".join(words[start:start + chunk_size])
        chunks.append(chunk)
        if start + chunk_size >= len(words):
            break

    return chunks


def build_document_chunks_for_workspace(workspace_id, chunk_size=200, overlap=50):
    """Create and return the chunk records for every document in a workspace."""
    workspace = Document._meta.get_field('workspace').remote_field.model.objects.get(pk=workspace_id)
    # After one failure, stop calling the service for the rest of this run.
    # Chunks left without a vector are picked up again next time.
    service_available = True

    for document in workspace.documents.all():
            if not document.extracted_text:
                continue

            chunks = chunk_text(document.extracted_text, chunk_size=chunk_size, overlap=overlap)
            for chunk_index, chunk_content in enumerate(chunks):
                chunk = DocumentChunk.objects.filter(
                    workspace=workspace,
                    document=document,
                    chunk_index=chunk_index,
                ).first()
                if chunk is None:
                    chunk = DocumentChunk(
                        workspace=workspace,
                        document=document,
                        chunk_index=chunk_index,
                    )
                elif (
                    chunk.content == chunk_content
                    and chunk.embedding_model == EMBEDDING_MODEL
                    and chunk.embedding_vector is not None
                ):
                    continue

                embedding = None
                if service_available:
                    embedding = generate_embedding(chunk_content, title=document.title)
                    service_available = embedding is not None

                chunk.content = chunk_content
                # Postgres searches the vector column. The JSON copy is only for databases
                # without vector search (SQLite), so it is not stored twice.
                chunk.embedding = [] if connection.vendor == 'postgresql' else (embedding or [])
                chunk.embedding_vector = embedding
                chunk.embedding_model = EMBEDDING_MODEL if embedding else ''
                chunk.save()

    return DocumentChunk.objects.filter(workspace_id=workspace_id).order_by('document_id', 'chunk_index')


def build_chunked_index(documents_dict, chunk_size=200, overlap=50):
    """
    Builds an inverted index based on text chunks rather than whole documents.
    
    documents_dict: {doc_id: full_text_string}
    
    Returns: 
    - inverted_index: {word: {chunk_id: frequency}}
    - chunk_mapping: {chunk_id: {"doc_id": doc_id, "text": original_chunk_text}}
    """
    inverted_index = {}
    chunk_mapping = {}

    for doc_id, full_text in documents_dict.items():
        chunks = chunk_text(full_text, chunk_size, overlap)

        for chunk_idx, chunk_text_data in enumerate(chunks):
            chunk_id = f"{doc_id}_chunk_{chunk_idx}"
            chunk_mapping[chunk_id] = {
                "doc_id": doc_id,
                "text": chunk_text_data,
            }

            tokens = preprocess_text(chunk_text_data)
            for token in tokens:
                if token not in inverted_index:
                    inverted_index[token] = {}
                inverted_index[token][chunk_id] = inverted_index[token].get(chunk_id, 0) + 1

    return inverted_index, chunk_mapping
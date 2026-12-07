import math
from django.db.models import Q
from django.db import connection
from pgvector.django import CosineDistance

from core.models import DocumentChunk
from core.services.preprocessor import preprocess_text
from core.services.ai_service import EMBEDDING_MODEL, generate_embedding


def cosine_similarity(vec_a, vec_b):
    if not vec_a or not vec_b:
        return 0.0

    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a)) or 1.0
    norm_b = math.sqrt(sum(b * b for b in vec_b)) or 1.0
    return dot / (norm_a * norm_b)


def rank_chunks(query, inverted_index, chunk_mapping):
    """Legacy keyword-only ranking kept for compatibility."""
    tokens = preprocess_text(query)
    scores = {}

    for token in tokens:
        if token in inverted_index:
            for chunk_id, freq in inverted_index[token].items():
                scores[chunk_id] = scores.get(chunk_id, 0) + freq

    ranked_chunk_ids = sorted(scores, key=scores.get, reverse=True)

    top_chunks = []
    for c_id in ranked_chunk_ids:
        if c_id in chunk_mapping:
            chunk_data = chunk_mapping[c_id]
            if isinstance(chunk_data, dict) and "text" in chunk_data:
                top_chunks.append(chunk_data["text"])
            elif isinstance(chunk_data, str):
                top_chunks.append(chunk_data)

    return top_chunks[:5]


def hybrid_retrieve_chunks(query, workspace_id=None, document_ids=None, owner_id=None, limit=5):
    """Hybrid retrieval combining lexical scoring and vector similarity."""
    query_tokens = set(preprocess_text(query))
    query_vector = generate_embedding(query, is_query=True)  # None: keywords only

    filters = Q()
    if workspace_id is not None:
        filters &= Q(workspace_id=workspace_id)
    if document_ids:
        filters &= Q(document_id__in=document_ids)
    if owner_id is not None:
        filters &= Q(document__owner_id=owner_id)

    chunks = DocumentChunk.objects.filter(filters).order_by('document_id', 'chunk_index')
    use_database_vectors = connection.vendor == 'postgresql' and query_vector
    if use_database_vectors:
        chunks = chunks.annotate(vector_distance=CosineDistance('embedding_vector', query_vector))

    scored = []
    for chunk in chunks:
        token_score = 0.0
        for token in query_tokens:
            if token in " ".join(preprocess_text(chunk.content)).lower():
                token_score += 1.0

        # Vectors from different models cannot be compared.
        if not query_vector or chunk.embedding_model != EMBEDDING_MODEL:
            vector_score = 0.0
        elif use_database_vectors and chunk.embedding_vector is not None:
            vector_score = max(0.0, 1.0 - float(chunk.vector_distance))
        else:
            vector_score = cosine_similarity(query_vector, chunk.embedding)
        combined = (token_score * 0.4) + (vector_score * 0.6)
        if combined <= 0 and not query_tokens:
            combined = 0.0

        scored.append({
            'chunk_id': chunk.id,
            'workspace_id': chunk.workspace_id,
            'document_id': chunk.document_id,
            'content': chunk.content,
            'section': chunk.section,
            'subsection': chunk.subsection,
            'page_number': chunk.page_number,
            'embedding': chunk.embedding,
            'score': combined,
            'keyword_score': token_score,
            'vector_score': vector_score,
        })

    scored.sort(key=lambda item: item['score'], reverse=True)
    return scored[:limit]


def build_context_from_candidates(candidates):
    """Build the final retrieval context and source metadata for the AI."""
    context_lines = []
    sources = []

    for item in candidates:
        content = (item.get('content') or '').strip()
        if not content:
            continue

        context_lines.append(content)
        sources.append({
            'chunk_id': item.get('chunk_id'),
            'document_id': item.get('document_id'),
            'workspace_id': item.get('workspace_id'),
            'section': item.get('section'),
            'subsection': item.get('subsection'),
            'page_number': item.get('page_number'),
            'score': item.get('score'),
        })

    return {
        'context': '\n---\n'.join(context_lines),
        'sources': sources,
    }

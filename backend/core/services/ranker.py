import math
from django.db.models import Case, IntegerField, Q, Value, When
from django.db import DatabaseError, connection, transaction
from pgvector.django import CosineDistance

from core.models import DocumentChunk
from core.services.preprocessor import STOPWORDS, preprocess_text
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


# How many chunks each side of the search may put forward for scoring.
VECTOR_CANDIDATES = 50
KEYWORD_CANDIDATES = 50
MIN_TOKEN_LENGTH = 2


def _query_tokens(query):
    """Words worth matching: filler words like "the" and "is" would match everything."""
    return {
        token for token in preprocess_text(query)
        if token not in STOPWORDS and len(token) >= MIN_TOKEN_LENGTH
    }


def _use_iterative_index_scan():
    """Let pgvector keep searching its index until the scope filters find enough rows.

    Without this, an approximate index search can return too few chunks when the
    notebook is a small slice of a large table. Needs pgvector 0.8 or newer; older
    versions simply do not have the setting.
    """
    try:
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SET LOCAL hnsw.iterative_scan = strict_order")
    except DatabaseError:
        pass


def _postgres_candidates(chunks, query_tokens, query_vector, limit):
    """Pick candidate chunks in the database instead of scoring every chunk in Python."""
    distance = CosineDistance('embedding_vector', query_vector) if query_vector else None
    found = {}

    with transaction.atomic():
        if query_vector:
            _use_iterative_index_scan()
            # ORDER BY distance LIMIT n is the shape the HNSW index can serve.
            nearest = (
                chunks.filter(embedding_model=EMBEDDING_MODEL)
                .exclude(embedding_vector=None)
                .annotate(vector_distance=distance)
                .order_by('vector_distance')[:VECTOR_CANDIDATES]
            )
            for chunk in nearest:
                found[chunk.id] = chunk

        if query_tokens:
            hits = sum(
                (Case(When(content__icontains=token, then=1), default=0, output_field=IntegerField())
                 for token in sorted(query_tokens)),
                Value(0),
            )
            matching = chunks.annotate(keyword_hits=hits).filter(keyword_hits__gt=0)
            if distance is not None:
                matching = matching.annotate(vector_distance=distance)
            for chunk in matching.order_by('-keyword_hits', 'document_id', 'chunk_index')[:KEYWORD_CANDIDATES]:
                found.setdefault(chunk.id, chunk)

        if not found:
            # Nothing to go on: offer the start of the material, as an unscored search would.
            for chunk in chunks.order_by('document_id', 'chunk_index')[:limit]:
                found[chunk.id] = chunk

    return list(found.values())


def hybrid_retrieve_chunks(query, workspace_id=None, document_ids=None, owner_id=None, limit=5):
    """Hybrid retrieval combining lexical scoring and vector similarity."""
    query_tokens = _query_tokens(query)
    query_vector = generate_embedding(query, is_query=True)  # None: keywords only

    filters = Q()
    if workspace_id is not None:
        filters &= Q(workspace_id=workspace_id)
    if document_ids:
        filters &= Q(document_id__in=document_ids)
    if owner_id is not None:
        filters &= Q(document__owner_id=owner_id)

    # The stored vector is read in the database; the JSON copy is never needed here.
    chunks = DocumentChunk.objects.filter(filters).defer('embedding')
    on_postgres = connection.vendor == 'postgresql'
    if on_postgres:
        candidates = _postgres_candidates(chunks, query_tokens, query_vector, limit)
    else:
        # SQLite has no vector search: score everything using the JSON copy.
        candidates = list(chunks.order_by('document_id', 'chunk_index').defer(None))

    scored = []
    for chunk in candidates:
        searchable = " ".join(preprocess_text(chunk.content)).lower()
        token_score = float(sum(1 for token in query_tokens if token in searchable))

        # Vectors from different models cannot be compared.
        if not query_vector or chunk.embedding_model != EMBEDDING_MODEL:
            vector_score = 0.0
        elif on_postgres:
            distance = getattr(chunk, 'vector_distance', None)
            vector_score = 0.0 if distance is None else max(0.0, 1.0 - float(distance))
        else:
            vector_score = cosine_similarity(query_vector, chunk.embedding)
        combined = (token_score * 0.4) + (vector_score * 0.6)

        scored.append({
            'chunk_id': chunk.id,
            'workspace_id': chunk.workspace_id,
            'document_id': chunk.document_id,
            'content': chunk.content,
            'section': chunk.section,
            'subsection': chunk.subsection,
            'page_number': chunk.page_number,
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

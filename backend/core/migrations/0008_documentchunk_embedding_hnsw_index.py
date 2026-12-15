from django.db import migrations


CREATE_HNSW_INDEX = """
CREATE INDEX IF NOT EXISTS documentchunk_embedding_vector_hnsw
ON core_documentchunk
USING hnsw (embedding_vector vector_cosine_ops)
WHERE embedding_vector IS NOT NULL
"""

DROP_HNSW_INDEX = """
DROP INDEX IF EXISTS documentchunk_embedding_vector_hnsw
"""


def create_hnsw_index(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        with schema_editor.connection.cursor() as cursor:
            cursor.execute(CREATE_HNSW_INDEX)


def drop_hnsw_index(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        with schema_editor.connection.cursor() as cursor:
            cursor.execute(DROP_HNSW_INDEX)


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0007_documentchunk_embedding_vector"),
    ]

    operations = [
        migrations.RunPython(create_hnsw_index, drop_hnsw_index),
    ]

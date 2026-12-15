from django.db import migrations

# On PostgreSQL the vector column is searched and the JSON copy is never read, so it
# only takes up space. Reversing the migration rebuilds the JSON from the vectors.
CLEAR = """
UPDATE core_documentchunk
SET embedding = '[]'::jsonb
WHERE embedding_vector IS NOT NULL AND embedding <> '[]'::jsonb
"""

RESTORE = """
UPDATE core_documentchunk
SET embedding = to_jsonb(embedding_vector::real[])
WHERE embedding_vector IS NOT NULL AND embedding = '[]'::jsonb
"""


def clear_json_copies(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute(CLEAR)


def restore_json_copies(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute(RESTORE)


class Migration(migrations.Migration):
    dependencies = [
        ("core", "0011_chatmessage"),
    ]

    operations = [
        migrations.RunPython(clear_json_copies, restore_json_copies),
    ]

"""A section of a book of wujūh, furūq, aḍdād or fields kept whole (P11.1f): the text the book prints after the
section's heading, so a reader reads the book's own section, not only the senses and pairs taken from it.

Revision ID: 0056
Revises: 0055
"""

from alembic import op

revision = "0056"
down_revision = "0055"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # a book's sections in its order come from the unique (source_id, seq) the table already has
    op.execute("alter table content.relation_entries add column body_ar text")


def downgrade() -> None:
    op.execute("alter table content.relation_entries drop column body_ar")

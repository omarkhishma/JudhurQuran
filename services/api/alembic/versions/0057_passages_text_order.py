"""A book's passages in their order, for its previous and next passage: the reader asks for the passage just before and
just after one by id inside its text, and without an index on (text_id, id) the planner walked the primary key back
through every other book's passages (130,390 rows, 25 s cold, for the first passage of a book loaded late).

Revision ID: 0057
Revises: 0056
"""

from alembic import op

revision = "0057"
down_revision = "0056"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("create index if not exists passages_text_order on content.passages (text_id, id)")


def downgrade() -> None:
    op.execute("drop index if exists content.passages_text_order")

"""A work's printed edition, the short name readers call it by, and how it is tied to the verses; a passage's own
heading (D-TAF1).

A commentary in the Quran's order is keyed by passage, one passage over each run of verses. A book that argues from the
verses it quotes (al-Saʿdī's al-Qawāʿid al-ḥisān) is keyed by citation: each of its sections stands under every verse
it cites, with the section's own title as the passage's heading and where in it the verse is cited (``marks``: the
quotation and its reference, as [start, end] offsets in the text), so a verse may have several passages of one work.

Revision ID: 0055
Revises: 0054
"""

from alembic import op

revision = "0055"
down_revision = "0054"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        alter table content.works
          add column edition_ar text,
          add column edition_en text,
          add column keyed_by text not null default 'passage' check (keyed_by in ('passage', 'citation')),
          add column scope_ar text,
          add column scope_en text,
          add column short_ar text,
          add column short_en text;
        alter table content.work_passages add column heading text, add column marks jsonb;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        alter table content.work_passages drop column heading, drop column marks;
        alter table content.works drop column edition_ar, drop column edition_en, drop column keyed_by,
          drop column scope_ar, drop column scope_en, drop column short_ar, drop column short_en;
        """
    )

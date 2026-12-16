"""The books of wujūh, furūq, aḍdād and fields read as books (P11.1f): each book's sections in its order, a section
whole as the book prints it, and the sections that concern a root — the book's own section on a word of the root, and
the sections that name a word of it (a sense named by another word, the other side of a «الفرق بين…»).

The text is the book's, cited with its page; which root a section concerns is our reading of its heading or of the
words it names (`relation_entries`, `relation_candidates`), said as such, and a link the editorial board rejected is
not offered (the verdict layer of `relations.py`). A source the board has not opened to readers before review
(``shown_extracted`` false: al-Mukhaṣṣaṣ's fields) is read as a book but links no root.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import Connection

from . import board
from .db import one, rows
from .relations import LAYER

_BOOK = """s.id, s.kind, s.sort_order, s.title_ar, s.title_en, s.author_ar, s.author_en, s.death_hijri, s.death_ce,
           s.edition_ar, s.edition_en, s.source_url, s.licence, s.licence_url, s.redistributable, s.attribution_ar,
           s.attribution_en, s.shown_extracted"""
_SECTION = """e.id, e.source_id, e.seq, e.printed_number, e.heading_ar, e.headword_ar, e.section_ar, e.root_key,
              e.match_method, e.match_confidence, e.page_vol, e.page, e.locator"""
# how much of a section a list gives before the reader opens it
EXCERPT = 600
ROOT_SECTIONS_PER_BOOK = 40


def books(conn: Connection) -> list[dict[str, Any]]:
    """The books in the order their authors died, each with how many sections it has."""
    return rows(
        conn,
        f"""select {_BOOK}, count(e.id)::int as sections,
                   count(e.id) filter (where e.body_ar is not null)::int as sections_with_text
            from content.relation_sources s left join content.relation_entries e on e.source_id = s.id
            group by s.id order by s.death_ce nulls last, s.sort_order""",
    )


def book(conn: Connection, source_id: str) -> dict[str, Any] | None:
    """A book and the index of its sections, each with its chapter, its page and how long it is."""
    b = one(conn, f"select {_BOOK} from content.relation_sources s where s.id = :id", {"id": source_id})
    if b is None:
        return None
    b["sections"] = rows(
        conn,
        f"""select {_SECTION}, coalesce(length(e.body_ar), 0)::int as length
            from content.relation_entries e where e.source_id = :id order by e.seq""",
        {"id": source_id},
    )
    for s in b["sections"]:
        s.pop("locator")
        if not b["shown_extracted"]:
            s["root_key"] = None
    return b


def section(conn: Connection, source_id: str, seq: int) -> dict[str, Any] | None:
    """One section whole, with the verses it cites (as the parsing resolved them), its neighbours and its book."""
    s = one(
        conn,
        f"""select {_SECTION}, e.body_ar, e.intro_ar from content.relation_entries e
            where e.source_id = :id and e.seq = :seq""",
        {"id": source_id, "seq": seq},
    )
    if s is None:
        return None
    b = one(conn, f"select {_BOOK} from content.relation_sources s where s.id = :id", {"id": source_id})
    assert b is not None
    verses: list[str] = []
    for r in rows(
        conn,
        "select verses from content.relation_candidates where entry_id = :e order by id",
        {"e": s["id"]},
    ):
        for v in r["verses"] or []:
            if v not in verses:
                verses.append(v)
    near = rows(
        conn,
        """(select seq, heading_ar from content.relation_entries where source_id = :id and seq < :seq
            order by seq desc limit 1)
           union all
           (select seq, heading_ar from content.relation_entries where source_id = :id and seq > :seq
            order by seq limit 1)""",
        {"id": source_id, "seq": seq},
    )
    if not b["shown_extracted"]:
        s["root_key"] = None
    return {
        **s,
        "verses": verses,
        "prev": next((n for n in near if n["seq"] < seq), None),
        "next": next((n for n in near if n["seq"] > seq), None),
        "book": b,
    }


def of_root(conn: Connection, root: str) -> list[dict[str, Any]]:
    """The sections of each book that concern a root, book by book in the order their authors died: the book's own
    section on a word of the root first («own»), then the sections that name one («names», with the words named and
    ``hit``, the book's passage that names it — a sense, or the other side of a difference); each whole."""
    rejected = {k for k, v in board.layer(conn, LAYER).items() if v["value"].get("verdict") == "rejected"}
    found = rows(
        conn,
        f"""with named as (
               -- the passage that names the word: a sense named by another word gives its sense's whole text
               select c.entry_id, array_agg(distinct coalesce(c.target_ar, c.sense_label_ar, c.headword_ar)) as words,
                      (array_agg(coalesce(p.text_ar, c.text_ar) order by c.id)
                        filter (where coalesce(p.text_ar, c.text_ar) is not null))[1] as hit
               from content.relation_candidates c
               left join content.relation_candidates p on p.id = c.derived_from
               where (c.target_root_key = :r or (c.root_key = :r and c.type <> 'field_member'))
                 and not (c.id = any(cast(:rejected as text[])))
               group by c.entry_id
           )
           select {_SECTION}, e.body_ar, length(e.body_ar)::int as length,
                  case when e.root_key = :r then 'own' else 'names' end as why,
                  n.words as named, n.hit, s.sort_order, s.death_ce
           from content.relation_entries e
           join content.relation_sources s on s.id = e.source_id and s.shown_extracted
           left join named n on n.entry_id = e.id
           where (e.root_key = :r or n.entry_id is not null) and e.body_ar is not null
           order by s.death_ce nulls last, s.sort_order, (e.root_key = :r) desc, e.seq""",
        {"r": root, "rejected": sorted(rejected)},
    )
    out: dict[str, dict[str, Any]] = {}
    for f in found:
        g = out.get(f["source_id"])
        if g is None:
            b = one(
                conn,
                f"select {_BOOK} from content.relation_sources s where s.id = :id",
                {"id": f["source_id"]},
            )
            g = out[f["source_id"]] = {"book": b, "total": 0, "sections": []}
        g["total"] += 1
        if len(g["sections"]) < ROOT_SECTIONS_PER_BOOK:
            f.pop("sort_order")
            f.pop("death_ce")
            f.pop("locator")
            if f["why"] == "own":
                f["named"] = f["hit"] = None
            g["sections"].append(f)
    return list(out.values())

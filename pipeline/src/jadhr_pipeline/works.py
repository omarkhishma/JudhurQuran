"""Tafsir and translation works: import verbatim texts into passages.

A passage covers a contiguous verse range. QuranEnc files carry one row per ayah. The
tafsir_api mirror copies a grouped passage's text into every member ayah, so consecutive
ayahs with byte-identical text are folded back into one passage (the original grouping).
Identical text in non-adjacent ayahs stays separate. Nothing is edited.

Works read from the Shamela 4 dataset (tafsir_shamela, D-TAF1) come keyed already: a commentary by the verse blocks
its author quotes (``shamela4-verse-blocks``), a book of rules by the verses each rule cites (``shamela4-cited-verses``,
one passage per rule and verse, with the rule's own title as its heading — a verse cited by two rules has two).
The works of the owner's decision of 2026-12-16 (tafsir_more) are keyed the same way from their own sources: Quranpedia's
dumps by the edition's verse headings (``quranpedia-dump``, the print's page notes kept with the passage), the
segmented Ẓilāl by its lessons (``zilal-segments``), and an OpenITI version by the verses each section quotes
(``openiti-citations``).
"""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from pathlib import Path
from typing import Any

import yaml

from . import tafsir_more, tafsir_shamela


class WorkError(ValueError):
    pass


def _quranenc(path: Path) -> list[tuple[int, int, str, str | None]]:
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    try:
        rows = con.execute(
            "select sura, aya, translation, footnotes from translations order by sura, aya"
        ).fetchall()
    finally:
        con.close()
    return [(int(s), int(a), t, (f or None)) for s, a, t, f in rows]


def _tafsir_api(path: Path) -> list[tuple[int, int, str, str | None]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return [(int(x["surah"]), int(x["ayah"]), x["text"], None) for x in data["ayahs"]]


_FOLIO = re.compile(r"[٠-٩]{1,4}/[أب](?=[\u0621-\u064A\s])")
_SPACE_BEFORE_PUNCT = re.compile(r"[ \t]+([.،؛:,)\]])")


def _strip_footnotes(text: str) -> tuple[str, int]:
    """Remove [[…]] footnotes, which may nest single-bracket references ([[… [فصلت: ١٠]]]) and may
    begin in the previous verse's text or run past the end of this one (the mirror splits by verse)."""
    out: list[str] = []
    n = 0
    i = 0
    # Does this verse's text open inside a footnote that began in the previous one? Only if a "]]"
    # comes before any "[[" while no single bracket is open ([كَقَوْلِهِ … [البقرة: ٨٣]] closes two
    # ordinary brackets, not a footnote).
    depth, j = 0, 0
    while j < len(text):
        if text.startswith("[[", j):
            break
        if text.startswith("]]", j) and depth == 0:
            i = j + 2
            # the punctuation that closed the previous verse's sentence stays with it
            while i < len(text) and text[i] in " .،؛:\n":
                i += 1
            n += 1
            break
        if text[j] == "[":
            depth += 1
        elif text[j] == "]" and depth > 0:
            depth -= 1
        j += 1
    while True:
        start = text.find("[[", i)
        if start == -1:
            out.append(text[i:])
            break
        out.append(text[i:start])
        n += 1
        depth, j = 0, start + 2
        while j < len(text):
            if text.startswith("]]", j) and depth == 0:
                break
            if text[j] == "[":
                depth += 1
            elif text[j] == "]" and depth > 0:
                depth -= 1
            j += 1
        if j >= len(text):  # runs past the end: the rest is footnote
            break
        i = j + 2
    return "".join(out), n


def strip_apparatus(text: str) -> tuple[str, int, int]:
    """The author's text without the modern editor's apparatus (decision D22): footnotes the edition
    prints inline as [[…]] (manuscript variants, sources, cross-references) and manuscript folio marks
    (٤٣/أ). Words the editor restored from other manuscripts in single brackets are the author's and
    stay. Returns (text, footnotes removed, folio marks removed)."""
    out, n_foot = _strip_footnotes(text)
    out, n_folio = _FOLIO.subn("", out)
    out = _SPACE_BEFORE_PUNCT.sub(r"\1", out)
    out = re.sub(r"[ \t]{2,}", " ", out)
    return out.strip(), n_foot, n_folio


KEYED = (
    "shamela4-verse-blocks",
    "shamela4-cited-verses",
    "quranpedia-dump",
    "zilal-segments",
    "openiti-citations",
)


def _keyed_rows(
    w: dict[str, Any], path: Path, verses: dict[tuple[int, int], str], surahs: list[dict[str, Any]]
) -> tuple[list[tafsir_more.Row], dict[str, Any]]:
    """(sūra, first verse, last verse, heading, text, notes, where the text cites the verse) from a work keyed by its
    own text."""
    counts = [s["verse_count"] for s in sorted(surahs, key=lambda s: s["number"])]
    if w["format"] == "quranpedia-dump":
        from .ecosystem.commentary import surah_names

        letters = {k: tafsir_shamela._letters(t) for k, t in verses.items()}
        return tafsir_more.quranpedia(path, counts, surah_names(surahs), w["print_notes"], letters)
    if w["format"] == "zilal-segments":
        return tafsir_more.zilal(path, counts)
    if w["format"] == "openiti-citations":
        records = [
            {"surah": s, "ayah": a, "key": f"{s}:{a}", "text_imlaei": t} for (s, a), t in verses.items()
        ]
        return tafsir_more.openiti_citations(path, records, surahs)
    pages, _ = tafsir_shamela.read_book(path.parent)
    if w["format"] == "shamela4-verse-blocks":
        blocks, report = tafsir_shamela.verse_blocks(pages, verses, surahs)
        return [(s, a, b, None, t, None, None) for s, a, b, t in blocks], report
    sections, report = tafsir_shamela.cited_verses(pages, verses, surahs)
    rows = [
        (s, a, a, heading, text, None, [list(span) for span in spans])
        for heading, cited, text in sections
        for (s, a), spans in sorted(cited.items())
    ]
    return rows, report


def build_works(
    raw: Path,
    registry: Path,
    verse_ids: dict[tuple[int, int], int],
    verses: dict[tuple[int, int], str] | None = None,
    surahs: list[dict[str, Any]] | None = None,
) -> tuple[list[dict], list[dict], dict]:
    """``verses`` (each verse's plain text) and ``surahs`` are needed by the works read from the Shamela 4 dataset,
    which are tied to the Quran by quotations checked against its text."""
    works_cfg = yaml.safe_load(registry.read_text(encoding="utf-8"))["works"]
    works_out: list[dict[str, Any]] = []
    passages_out: list[dict[str, Any]] = []
    report: dict[str, Any] = {}
    pid = 0
    for order, w in enumerate(works_cfg, start=1):
        path = raw / w["file"]
        if not path.exists():
            report[w["id"]] = {"status": "missing-file", "file": w["file"]}
            continue
        sha = hashlib.sha256(path.read_bytes()).hexdigest()
        if w["format"] in KEYED:
            if verses is None or surahs is None:
                raise WorkError(f"{w['id']}: the Quran's verses and sūras are needed to key this work")
            keyed, keyed_report = _keyed_rows(w, path, verses, surahs)
            passages = []
            for s, a, b, heading, text, notes, marks in keyed:
                if (s, a) not in verse_ids or (s, b) not in verse_ids:
                    raise WorkError(f"{w['id']}: unknown verse {s}:{a}-{b}")
                pid += 1
                passages.append(
                    {
                        "id": pid,
                        "work_id": w["id"],
                        "verse_from": verse_ids[(s, a)],
                        "verse_to": verse_ids[(s, b)],
                        "heading": heading,
                        "text": text,
                        "footnotes": notes,
                        "marks": marks,
                    }
                )
            passages.sort(key=lambda p: (p["verse_from"], p["id"]))
            passages_out += passages
            covered = len({v for p in passages for v in range(p["verse_from"], p["verse_to"] + 1)})
            works_out.append(_work_row(w, order, sha, covered, len(passages)))
            report[w["id"]] = {
                "status": "ok",
                "verses_covered": covered,
                "passages": len(passages),
                "chars": sum(len(p["text"]) for p in passages),
                "sha256": sha,
                "keyed": keyed_report,
            }
            continue
        if w["format"] == "quranenc-sqlite":
            rows = _quranenc(path)
        elif w["format"] == "tafsir-api":
            rows = _tafsir_api(path)
        else:
            raise WorkError(f"{w['id']}: unknown format {w['format']}")
        rows = [r for r in rows if r[2] and r[2].strip()]
        apparatus = {"footnotes": 0, "folio_marks": 0}
        if w.get("strip_apparatus"):
            cleaned = []
            for s, a, text, foot in rows:
                text, n_foot, n_folio = strip_apparatus(text)
                apparatus["footnotes"] += n_foot
                apparatus["folio_marks"] += n_folio
                cleaned.append((s, a, text, foot))
            rows = [r for r in cleaned if r[2]]
        seen = set()
        for s, a, _, _ in rows:
            if (s, a) not in verse_ids:
                raise WorkError(f"{w['id']}: unknown verse {s}:{a}")
            if (s, a) in seen:
                raise WorkError(f"{w['id']}: duplicate verse {s}:{a}")
            seen.add((s, a))
        rows.sort(key=lambda r: verse_ids[(r[0], r[1])])
        passages: list[dict[str, Any]] = []
        for s, a, text, foot in rows:
            vid = verse_ids[(s, a)]
            last = passages[-1] if passages else None
            if (
                w["format"] == "tafsir-api"
                and last is not None
                and last["text"] == text
                and last["verse_to"] == vid - 1
            ):
                last["verse_to"] = vid
                continue
            pid += 1
            passages.append(
                {
                    "id": pid,
                    "work_id": w["id"],
                    "verse_from": vid,
                    "verse_to": vid,
                    "heading": None,
                    "text": text,
                    "footnotes": foot,
                }
            )
        passages_out += passages
        covered = sum(p["verse_to"] - p["verse_from"] + 1 for p in passages)
        works_out.append(_work_row(w, order, sha, covered, len(passages)))
        report[w["id"]] = {
            "status": "ok",
            "verses_covered": covered,
            "passages": len(passages),
            "chars": sum(len(p["text"]) for p in passages),
            "sha256": sha,
            "apparatus_removed": apparatus if w.get("strip_apparatus") else None,
        }
    return works_out, passages_out, report


def _work_row(w: dict[str, Any], order: int, sha: str, covered: int, count: int) -> dict[str, Any]:
    return {
        "id": w["id"],
        "kind": w["kind"],
        "lang": w["lang"],
        "level": w.get("level"),
        "title_ar": w["title_ar"],
        "title_en": w["title_en"],
        # the name readers call the work by («السعدي», «ابن كثير»), for choosing among many
        "short_ar": w.get("short_ar"),
        "short_en": w.get("short_en"),
        "author_ar": w["author_ar"],
        "author_en": w["author_en"],
        "source_id": w["source"],
        "version": w["version"],
        "file_sha256": sha,
        "sort_order": order,
        "default_for": w.get("default_for"),
        "strip_leading_number": bool(w.get("strip_leading_number")),
        "verse_coverage": covered,
        "passage_count": count,
        # the printed edition the digital text follows, and how the work is tied to the verses: by passage (a
        # commentary in the Quran's order) or by citation (a book that quotes the verses it argues from)
        "edition_ar": w.get("edition_ar"),
        "edition_en": w.get("edition_en"),
        "keyed_by": w.get("keyed_by", "passage"),
        "scope_ar": w.get("scope_ar"),
        "scope_en": w.get("scope_en"),
    }

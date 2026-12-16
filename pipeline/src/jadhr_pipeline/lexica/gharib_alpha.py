"""al-Sijistānī's Gharīb al-Qurʾān (Nuzhat al-qulūb, P11.1e): glosses filed by the first letter of the Quran's word and
its vowel («باب التاء» · «فصل التاء المفتوحة»), each section running through the Quran in its order, the items run on
in one paragraph::

    تبلو: تختبر. ترهقهم: تغشاهم. وَمِنْه قَوْلهم: غُلَام مراهق أَي قد غشي الِاحْتِلَام. تَبْدِيل: تَغْيِير الشَّيْء…

An item opens where a phrase stands before a colon — after a full stop, a line's start or a closing bracket — that the
Quran contains and that begins with its section's letter («وَمِنْه قَوْلهم:» and «وإبدال:» are not the Quran's, so
they stay in the gloss before them). Its place is the phrase's first occurrence at or after the previous item's
(the section's order), else its first occurrence anywhere (counted). The gloss is the item's text as printed, phrase
included; the editor's «[فصل]» between groups is dropped (``separator-lines-dropped``). Rows go to the gharīb glosses
with the verse and the words aligned, as Ibn Qutaybah's do.
"""

from __future__ import annotations

import re
from bisect import bisect_right
from collections import defaultdict
from typing import Any

from jadhr_arabic import normalize, skeleton, strip_marks

from .gharib import WordIndex, phrase_tokens
from .registry import WorkSpec
from .shamela import Counters, Line, TocEntry

_SECTION = re.compile(r"^(?:باب|فصل)\s+(\S+)")
_LETTER = {
    "الهمزة": "ا", "الألف": "ا", "الباء": "ب", "التاء": "ت", "الثاء": "ث", "الجيم": "ج", "الحاء": "ح", "الخاء": "خ",
    "الدال": "د", "الذال": "ذ", "الراء": "ر", "الزاي": "ز", "الزاء": "ز", "السين": "س", "الشين": "ش", "الصاد": "ص",
    "الضاد": "ض", "الطاء": "ط", "الظاء": "ظ", "العين": "ع", "الغين": "غ", "الفاء": "ف", "القاف": "ق", "الكاف": "ك",
    "اللام": "ل", "الميم": "م", "النون": "ن", "الهاء": "ه", "الواو": "و", "الياء": "ي",
}  # fmt: skip
_START = re.compile(r"(?:^|(?<=[.\n\]؛]))\s*")
_DROP = re.compile(r"\[فصل\]")
MAX_WORDS = 8


class _Finder:
    """Every verse a phrase occurs in, in mushaf order (WordIndex's three tiers, verse by verse)."""

    def __init__(self, index: WordIndex) -> None:
        self.index = index
        self.by_skel: dict[str, set[tuple[int, int]]] = defaultdict(set)
        for v, ws in index.by_verse.items():
            for w in ws:
                self.by_skel[skeleton(w.get("text_imlaei") or w.get("norm") or "")].add(v)
                self.by_skel[skeleton(w.get("norm") or "")].add(v)
        self.order = sorted(index.by_verse)
        self._cache: dict[tuple[str, ...], list[tuple[int, tuple[int, int], list[str]]]] = {}

    def where(self, tokens: list[str]) -> list[tuple[int, tuple[int, int], list[str]]]:
        key = tuple(tokens)
        if key in self._cache:
            return self._cache[key]
        first = tokens[0]
        cands = set(self.index.by_token.get(first, ())) | self.by_skel.get(skeleton(first), set())
        for c in ("و", "ف", "ب", "ل", "ك", "ال"):
            cands |= self.index.by_token.get(c + first, set())
        out: list[tuple[int, tuple[int, int], list[str]]] = []
        for v in sorted(
            cands
        ):  # each verse at its best tier: the exact spelling, the letters' skeleton, a clitic
            ws = self.index.by_verse[v]
            for tier in (0, 1, 2):
                hit = next(
                    (
                        [ws[i + j]["location"] for j in range(len(tokens))]
                        for i in range(len(ws) - len(tokens) + 1)
                        if all(self.index._eq(tier, t, ws[i + j]) for j, t in enumerate(tokens))
                    ),
                    None,
                )
                if hit:
                    out.append((tier, v, hit))
                    break
        self._cache[key] = out
        return out


def build_alpha_glosses(
    spec: WorkSpec,
    lines: list[Line],
    toc: dict[int, TocEntry],
    index: WordIndex,
    counters: Counters,
    id_base: int,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    sid = spec.cfg["shamela_id"]
    finder = _Finder(index)
    # the text of each section as one stream, with where each line starts (for pages and source addresses)
    sections: list[tuple[str, str, list[int], list[Line]]] = []
    letter: str | None = None
    buf: list[str] = []
    starts: list[int] = []
    owners: list[Line] = []
    started = False

    def flush() -> None:
        nonlocal buf, starts, owners
        if letter and buf:
            sections.append((letter, "".join(buf), starts, owners))
        buf, starts, owners = [], [], []

    for line in lines:
        # a section's heading line, its anchor sometimes inside brackets («( <span>[فصل] الْبَاء الْمَفْتُوحَة)</span>»)
        sl = (
            next((sp for sp in line.spans if sp.toc_id in toc), None) if len(line.text.strip()) < 60 else None
        )
        if sl is not None and sl.toc_id is not None:
            m = _SECTION.match(strip_marks(toc[sl.toc_id].title).replace("[فصل]", "فصل").strip("()[] "))
            if m and m.group(1) in _LETTER:
                flush()
                started = True
                letter = _LETTER[m.group(1)]
                counters.add("front-matter-skipped:section-headings")
                continue
            flush()
            letter = None
            continue
        if not started or letter is None:
            counters.add("front-matter-skipped:chars", len(line.text))
            continue
        text, k = _DROP.subn("", line.text)
        counters.add("separator-lines-dropped", k)
        starts.append(sum(len(b) for b in buf))
        owners.append(line)
        buf.append(text + "\n")
    flush()

    rows: list[dict[str, Any]] = []
    unplaced: list[str] = []
    out_of_order = 0
    items = 0
    next_id = id_base
    for letter, stream, starts, owners in sections:
        bounds: list[tuple[int, tuple[int, int], list[str], str]] = []
        prev = (0, 0)
        for colon in re.finditer(":", stream):
            seg_start = max(stream.rfind(ch, 0, colon.start()) for ch in ".\n]؛") + 1
            phrase = stream[seg_start : colon.start()].strip()
            if not phrase or len(phrase.split()) > MAX_WORDS:
                continue
            toks = phrase_tokens(phrase)
            # its letter is the word's own, the article off («الرَّحْمَن» under الراء)
            head = normalize(toks[0])
            if head.startswith("ال") and len(head) > 3:
                head = head[2:]
            if not toks or head[:1].replace("أ", "ا").replace("إ", "ا") != letter:
                continue
            hits = finder.where(toks)
            if not hits and len(toks) == 2 and toks[1].startswith("و"):
                hits = finder.where(toks[:1])  # a word and its variant («زكاء وزكاة», «لدى ولدن»)
            if not hits:
                continue
            # the first occurrence after the previous item (the section's order), else the best spelling anywhere
            after = sorted((h for h in hits if h[1] >= prev), key=lambda h: h[1])
            if not after:
                out_of_order += 1
            _, v, locs = (after or sorted(hits, key=lambda h: (h[0], h[1])))[0]
            prev = v
            lead = len(stream[seg_start : colon.start()]) - len(stream[seg_start : colon.start()].lstrip())
            bounds.append((seg_start + lead, v, locs, phrase))
        for i, (b, v, locs, phrase) in enumerate(bounds):
            end = bounds[i + 1][0] if i + 1 < len(bounds) else len(stream)
            gloss = re.sub(r"[ \t]*\n[ \t]*", " ", stream[b:end]).strip()
            gloss = re.sub(r"[ \t]{2,}", " ", gloss)
            li = bisect_right(starts, b) - 1
            lj = bisect_right(starts, max(b, end - 1)) - 1
            p0, p1 = owners[li].page, owners[lj].page
            ref = p0.ref if p0 is p1 or p0.ref == p1.ref else f"{p0.ref}-{p1.page_num}"
            items += 1
            next_id += 1
            rows.append(
                {
                    "id": next_id,
                    "work_id": spec.id,
                    "surah": v[0],
                    "ayah": v[1],
                    "phrase": phrase,
                    "gloss": gloss,
                    "word_locations": locs,
                    "page_ref": ref,
                    "source_ref": f"shamela:{sid}:page-{owners[li].page.shamela_page_id}:item-{items}",
                }
            )
        counters.add("gharib-alpha-items", len(bounds))
        if bounds and bounds[0][0] > 0 and stream[: bounds[0][0]].strip():
            unplaced.append(stream[: bounds[0][0]].strip()[:80])
    report = {
        "sections": len(sections),
        "items": items,
        "glosses": len(rows),
        "aligned": len(rows),
        "placed_before_the_previous_item": out_of_order,
        "text_before_the_first_item": unplaced,
    }
    return rows, report

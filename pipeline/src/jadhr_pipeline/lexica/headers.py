"""Article segmentation for Shamela works whose TOC lists only chapters, the articles being marked by a header in the
text (P11.1e): ʿUmdat al-ḥuffāẓ and Mujmal al-lugha.

``header_style``:

* ``spaced-line`` (ʿUmda) — the root's letters spaced, alone on the line, with the colon the typing mostly put after
  them («ج م ع:», «أهـ ل:», «ر وح؛», «ن ز ل»), beginning with the letters of its chapter («فصل الألف مع الباء»).
* ``word-colon`` (Mujmal) — the root unvowelled at the line's start with a colon and the article's first words
  («أبت: أبت النهار…», «خز: الخزُّ…»), or alone with a full stop («أبد.»). A chapter («باب الهمزة والباء وما
  يثلثهما», «باب الخاء وما بعدها في المضاعف») names the letters its roots begin with; a header must begin with them
  and carry no vowel marks, so the words glossed in the article («الخززُ:», «قال:») stay in its text.

A TOC heading closes the running article; the text under it up to the next header is chapter prose and is not
imported. Two editorial rules a work may set, each counted:

* ``editor_numbering`` — the editor's running number before a verse of poetry («٢٩٧ - بأرعن…»): removed.
* ``editor_labels`` — the editor's bracketed metre label («قال: [من البسيط]»): removed with the space before it.

Splitting only inserts boundaries; no other text is moved or changed.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field, replace
from typing import Any

from jadhr_arabic import strip_marks

from .anchored import title_letters
from .registry import WorkSpec
from .shamela import Counters, Line, TocEntry, assemble
from .tocworks import RawArticle

_SPACED = re.compile(r"^((?:[ء-ي]ـ?[ء-ي]?ـ?\s){1,4}[ء-ي]ـ?[ء-ي]?ـ?)\s*([:؛،.]?)\s*$")
_WORD = re.compile(r"^([ء-ي]{2,5})\s*(?::\s*(.*)|\.\s*)$", re.S)
# words that open a line with a colon inside an article: who said it, and how it is said
_NOT_HEADERS = {
    "قال",
    "قالت",
    "قالوا",
    "قيل",
    "قلت",
    "يقال",
    "ويقال",
    "وقال",
    "وقيل",
    "أنشد",
    "وأنشد",
    "ينشد",
    "تقول",
}
_MARKS = re.compile(r"[ً-ْٰ]")
_LETTER_NAMES = {
    "الألف": "ء", "الهمزة": "ء", "الباء": "ب", "التاء": "ت", "الثاء": "ث", "الجيم": "ج", "الحاء": "ح", "الخاء": "خ",
    "الدال": "د", "الذال": "ذ", "الراء": "ر", "الزاي": "ز", "الزاء": "ز", "السين": "س", "الشين": "ش", "الصاد": "ص",
    "الضاد": "ض", "الطاء": "ط", "الظاء": "ظ", "العين": "ع", "الغين": "غ", "الفاء": "ف", "القاف": "ق", "الكاف": "ك",
    "اللام": "ل", "الميم": "م", "النون": "ن", "الهاء": "ه", "الواو": "و", "الياء": "ي",
}  # fmt: skip
_FOLD = str.maketrans({"أ": "ء", "إ": "ء", "آ": "ء", "ا": "ء", "ؤ": "ء", "ئ": "ء", "ى": "ي", "ة": "ه"})


def section_letters(title: str) -> str:
    """«باب الهمزة والباء وما يثلثهما» → «ءب»; «باب الخاء وما بعدها في المضاعف» → «خ»; «كتاب الثاء» → «ث»."""
    out = ""
    for i, tok in enumerate(strip_marks(title).replace("،", " ").split()):
        t = tok[1:] if i and tok.startswith("و") and tok[1:] in _LETTER_NAMES else tok
        if t == "مع" and out:  # «فصل الألف مع الباء»
            continue
        if t in _LETTER_NAMES:
            out += _LETTER_NAMES[t]
            if len(out) == 2:
                break
        elif out:
            break
    return out


@dataclass
class _Open:
    head: str
    source_ref: str
    lines: list[Line] = field(default_factory=list)
    first_text: str | None = None


def split_headers(
    spec: WorkSpec, lines: list[Line], toc: dict[int, TocEntry], counters: Counters
) -> tuple[list[RawArticle], dict[str, Any]]:
    cfg = spec.cfg
    sid = cfg["shamela_id"]
    style = cfg["header_style"]
    numbering = re.compile(cfg["editor_numbering"]) if cfg.get("editor_numbering") else None
    labels = re.compile(cfg["editor_labels"]) if cfg.get("editor_labels") else None
    start_title = cfg.get("start_title")
    out: list[RawArticle] = []
    current: _Open | None = None
    letters = ""
    started = start_title is None
    skipped = 0
    rejected: list[str] = []

    def close() -> None:
        nonlocal current
        if current is not None:
            body, ref = assemble(current.lines, counters, current.first_text)
            out.append(RawArticle(current.head, body, ref, current.source_ref))
        current = None

    for n, line in enumerate(lines):
        sl = line.span_line or line.leading_span
        if sl is not None and sl.toc_id in toc:
            close()
            title = toc[sl.toc_id].title
            if not started and strip_marks(title).strip().startswith(start_title or ""):
                started = True
            letters = section_letters(title) or letters
            counters.add("front-matter-skipped:section-headings")
            continue
        text = line.text
        if numbering is not None:
            text, k = numbering.subn("", text, count=1)
            counters.add("editor-numbering-removed", k)
        if labels is not None:
            text, k = labels.subn("", text)
            counters.add("editor-labels-removed", k)
        if text != line.text:
            line = replace(line, text=text)
        head: str | None = None
        rest = ""
        t = text.strip()
        if started and style == "spaced-line":
            m = _SPACED.match(t)
            folded = title_letters(m.group(1)).translate(_FOLD) if m else ""
            # the root begins with its bāb's letter (a faṣl the TOC lost must not reject it); «ن ز ل» may lack its colon
            if (
                m
                and (not letters or folded.startswith(letters[:1]))
                and (m.group(2) or len(m.group(1).split()) >= 3)
            ):
                head = m.group(1).strip()
                if m.group(2):
                    counters.add("heading-separator-dropped")
        elif started and style == "word-colon":
            m = _WORD.match(t)
            if m and not _MARKS.search(m.group(1)):
                word = m.group(1)
                folded = word.translate(_FOLD)
                article = word.startswith("ال") and letters != "ءل"
                if letters and folded.startswith(letters) and not article and word not in _NOT_HEADERS:
                    head, rest = word, (m.group(2) or "")
                    counters.add("heading-separator-dropped")
                elif (
                    letters
                    and folded[:1] == letters[:1]
                    and len(word) <= 4
                    and not article
                    and word not in _NOT_HEADERS
                ):
                    # a bāb the TOC lost («باب القاف والباء…»): the header names its letters, and they lead on
                    head, rest = word, (m.group(2) or "")
                    letters = folded[:2]
                    counters.add("heading-separator-dropped")
                    counters.add("heading-in-a-bab-without-heading")
                elif len(rejected) < 400:
                    rejected.append(word)
        if head is not None:
            close()
            current = _Open(head, f"shamela:{sid}:page-{line.page.shamela_page_id}:line-{n}")
            if rest.strip():
                current.lines.append(line)
                current.first_text = rest
            continue
        if current is not None:
            current.lines.append(line)
        else:
            skipped += len(text)
    close()
    counters.add("front-matter-skipped:chars", skipped)
    return out, {"headers_rejected_sample": rejected[:60], "headers_rejected": len(rejected)}


__all__ = ["section_letters", "split_headers", "title_letters"]

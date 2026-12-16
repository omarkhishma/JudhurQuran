"""Article segmentation for Shamela works whose TOC anchors every article in the text (P11.1e): Mukhtār al-Ṣiḥāḥ,
Asās al-balāgha, al-Miṣbāḥ al-munīr, al-Nihāya, Tuḥfat al-arīb, Baṣāʾir dhawī al-tamyīz and al-Muḥkam.

The TOC lists the articles in order; the typing anchors each at its heading. A heading is

* a line that opens with the article's anchor — alone («(دَمَسَ)», «ذ هـ ب») or followed by the article's first words
  («ز هـ ر: (الزُّهْدُ)…», «(ب ل ع) : بَلَعْتُ…», «شيع: ﴿شيعا﴾…»); only punctuation or digits may stand before it;
* a plain line that is the expected heading where the typist set the anchor inside the previous line's words
  («…وَقِيلَ أرادَ<span> دِمْنَ</span>ة ال» then «(دَمَنَ)»): the anchor in the text is ignored and its text kept.

``title_style`` says which TOC titles are articles and what they file the article under:

* ``root``   — a root written out, spaced or not, bracketed or not («أج ج», «هـ ر ع», «(ء ث م)», «(وَقَا)», «شيع»).
* ``basira`` — Baṣāʾir: «بصيرة فى X»; the word X is the headword, read to its root by the Quran's words (match_heads
  holds the reading; lexica/__init__.py maps it as a reading, never as a printed root).
* ``muhkam`` — al-Muḥkam's permutation groups: a group title names its letters («العين والشين والطاء») and heads the
  first permutation the text treats; «مقلوبه: (ع ط ش)» heads each further one. A group's article is filed under the
  permutation its first word spells (عَشَطَهُ → عشط), else under the permutations no «مقلوبه» of the group names.

TOC entries under a parent that ``article_parent`` does not match (or at the top level, unless ``top_level_articles``)
are sections: their heading closes the running article and the text under them, up to the next article, is section
prose and not imported. ``stray_titles`` are TOC titles that are neither (a sub-heading inside an article: they stay
in its text). Splitting only inserts boundaries; the few lines a work's own rules drop are counted per rule.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from itertools import permutations
from typing import Any

from jadhr_arabic import strip_marks

from .registry import WorkSpec
from .shamela import Counters, Line, TocEntry, assemble
from .tocworks import RawArticle

LOOKAHEAD = 6
_JUNK = re.compile(r"[\s()\[\]{}:؛،,.\-ـ«»]")
_LETTER = re.compile(r"[ء-يٱ]")
_ONLY_LETTERS = re.compile(r"^[ء-يٱ]+$")
_LEAD_OK = re.compile(r"^[\s٠-٩0-9\-–.*()\[\]]*$")
_BASIRA = re.compile(r"^بصيرة\.*\s*(?:فى|في)\s+(.+?)\s*$")
_CLOSING = re.compile(r"^\s*\u0640?\s*[\])]\s*:?\s*")
_MAQLUB = re.compile(r"^مقلوب[ةه]\s*:?\s*\(?\s*((?:[\u0621-\u064a\u0640]{1,2}\s?){2,5})\)?")
_LETTER_NAMES = {
    "عين": "ع", "حاء": "ح", "هاء": "ه", "خاء": "خ", "غين": "غ", "قاف": "ق", "كاف": "ك", "جيم": "ج", "شين": "ش",
    "شن": "ش", "ضاد": "ض", "صاد": "ص", "سين": "س", "زاي": "ز", "زاى": "ز", "زاء": "ز", "طاء": "ط", "دال": "د",
    "تاء": "ت", "ظاء": "ظ", "ذال": "ذ", "ثاء": "ث", "راء": "ر", "لام": "ل", "نون": "ن", "فاء": "ف", "باء": "ب",
    "ميم": "م", "واو": "و", "ياء": "ي", "همزة": "ء", "ألف": "ا", "الف": "ا",
}  # fmt: skip
_FOLD = str.maketrans({"أ": "ء", "إ": "ء", "آ": "ء", "ؤ": "ء", "ئ": "ء", "ٱ": "ا", "ى": "ي", "ة": "ه"})


def title_letters(text: str) -> str:
    """A heading's letters: marks, tatweel («هـ»), brackets, spaces and the colon after it dropped."""
    return _JUNK.sub("", strip_marks(text))


_HEAD_PREFIX = re.compile(r"^\s*([(\[][^()\[\]]{1,24}[)\]])\s*:?")


def head_part(title: str) -> str:
    """The heading a title begins with: its bracketed root when the anchor runs on into the article's first words
    («(ء ش ن) : الأشنان بضم الهمزة…», al-Miṣbāḥ), else the whole title."""
    m = _HEAD_PREFIX.match(title)
    return m.group(1) if m and title[m.end() :].strip() else title


def _root_title(title: str) -> str | None:
    s = title_letters(head_part(title))
    return s if s and _ONLY_LETTERS.match(s) and 2 <= len(s) <= 6 else None


def _name(tok: str, joined: bool) -> str | None:
    if joined and tok.startswith("و"):
        tok = tok[1:]
    return _LETTER_NAMES.get(tok[2:]) if tok.startswith("ال") else None


def group_letters(title: str) -> tuple[str, str | None] | None:
    """A permutation group's title → its letters and, when the title goes on to spell it, the article's permutation:
    «العين والشين والطاء» → («عشط», None); «السين والراء واللام س ر ل» → («سرل», «سرل»); «باب الثلاثي الصحيح
    الضاد والسين والراء ض ر س» → («ضسر», «ضرس»). None when the title names fewer than two letters in a row."""
    toks = strip_marks(title).split()
    for start in range(len(toks)):
        first = _name(toks[start], False)
        if first is None:
            continue
        letters, i = first, start + 1
        while i < len(toks) and (n := _name(toks[i], True)) is not None and len(letters) < 5:
            letters += n
            i += 1
        if len(letters) < 2:
            return None
        spelled = "".join(t.replace("\u0640", "") for t in toks[i : i + len(letters)])
        rest = toks[i : i + len(letters)]
        explicit = (
            spelled
            if len(rest) == len(letters)
            and all(len(t.replace("\u0640", "")) == 1 for t in rest)
            and sorted(_fold(spelled)) == sorted(_fold(letters))
            else None
        )
        return letters, explicit
    return None


@dataclass(frozen=True)
class _Article:
    toc_id: int
    title: str
    key: str  # folded letters to compare a heading line with (never displayed)
    headword: str
    heads: tuple[str, ...] = ()  # root-mapping heads when they differ from the headword
    group: str | None = None  # al-Muḥkam: the permutation group's letters
    unread: bool = False  # al-Muḥkam: the title does not spell the permutation; the text decides


@dataclass
class _Open:
    art: _Article
    source_ref: str
    lines: list[Line] = field(default_factory=list)
    first_text: str | None = None


def _fold(s: str) -> str:
    return s.translate(_FOLD)


def _articles(spec: WorkSpec, toc: dict[int, TocEntry]) -> tuple[list[_Article], set[int], set[int]]:
    cfg = spec.cfg
    style = cfg.get("title_style", "root")
    parent_re = re.compile(cfg["article_parent"]) if cfg.get("article_parent") else None
    top = bool(cfg.get("top_level_articles"))
    stray_re = re.compile(cfg["stray_titles"]) if cfg.get("stray_titles") else None
    entries = sorted(toc.values(), key=lambda e: e.order)
    arts: list[_Article] = []
    stray: set[int] = set()
    group: str | None = None
    for e in entries:
        title = e.title.strip()
        plain = strip_marks(title)
        if stray_re and stray_re.search(plain):
            stray.add(e.shamela_title_id)
            continue
        parent_ok = (e.parent_title is None and top) or (
            e.parent_title is not None
            and parent_re is not None
            and bool(parent_re.search(strip_marks(e.parent_title)))
        )
        if not parent_ok:
            group = None
            continue
        if style == "root":
            letters = _root_title(title)
            if letters:
                arts.append(
                    _Article(e.shamela_title_id, title, _fold(letters), head_part(title).rstrip(" :"))
                )
        elif style == "basira":
            m = _BASIRA.match(plain)
            if m:
                word = m.group(1).strip()
                arts.append(_Article(e.shamela_title_id, title, _fold(title_letters(title)), word))
        elif style == "muhkam":
            key = _fold(title_letters(title))
            plain = plain.strip().strip("()[]").strip()  # «(الزاي والطاء واللام)», «(مقلوبه)»
            if _SPACED.match(plain):  # a root spelled out on its own («(ق ن غ ر)», the quadriliterals)
                letters = title_letters(plain)
                arts.append(_Article(e.shamela_title_id, title, key, title, (letters,), group or letters))
                continue
            if plain.startswith("مقلوب") and group is not None:
                m = _MAQLUB.match(plain)
                if m:  # «مقلوبه: (ع ط ش)», «مقلوبه: (ر ش ش) و (ر ش ر ش)»: the first spelled
                    arts.append(
                        _Article(e.shamela_title_id, title, key, title, (title_letters(m.group(1)),), group)
                    )
                else:  # a bare «مقلوبه»
                    arts.append(_Article(e.shamela_title_id, title, key, title, (), group, True))
                continue
            g = group_letters(plain)
            if g:
                group, explicit = g
                arts.append(
                    _Article(
                        e.shamela_title_id,
                        title,
                        key,
                        title,
                        (explicit,) if explicit else (),
                        group,
                        not explicit,
                    )
                )
            else:
                group = None  # «أبواب العين مع الشين», «الثنائي المضاعف…»: a section
        else:
            raise ValueError(f"{spec.id}: unknown title_style {style}")
    ids = {a.toc_id for a in arts}
    sections = {e.shamela_title_id for e in entries if e.shamela_title_id not in ids | stray}
    return arts, sections, stray


def _group_heads(arts: list[_Article]) -> dict[int, tuple[str, ...]]:
    """al-Muḥkam: for each article whose title does not spell its permutation, the permutations it may treat — those
    no other title of its group spells."""
    out: dict[int, tuple[str, ...]] = {}
    i = 0
    while i < len(arts):
        g = arts[i].group
        if g is None:
            i += 1
            continue
        j = i + 1
        while j < len(arts) and arts[j].group == g and not (arts[j].heads == () and not arts[j].unread):
            if not arts[j].title.startswith("مقلوب") and group_letters(strip_marks(arts[j].title)):
                break  # the next group (the same letters again in another section)
            j += 1
        run = arts[i:j]
        named = {_fold(a.heads[0]) for a in run if a.heads}
        perms = tuple(p for p in dict.fromkeys("".join(p) for p in permutations(g)) if _fold(p) not in named)
        for a in run:
            if a.unread:
                out[a.toc_id] = perms or (g,)
        i = j
    return out


_SPACED = re.compile(r"^(?:[\u0621-\u064a]\u0640?\s+){1,4}[\u0621-\u064a]\u0640?$")
_UNTAGGED_MAQLUB = re.compile(r"^\(?مقلوب[ةه]\)?\s*:?\s*(?:\(((?:[\u0621-\u064a]\u0640?\s?){2,5})\))?\s*:?$")
_LABEL = re.compile(r"^\[([^\]]{2,14})\]\s*")


def _spelled(word: str, perm: str) -> bool:
    """The permutation's letters, in order, in the word (the article's first word, article and marks off)."""
    w = _fold(title_letters(word))
    if w.startswith("ال") and len(w) > 3:
        w = w[2:]
    it = iter(w)
    return all(any(ch == _fold(p) or (p in "اوي" and ch in "اويء") for ch in it) for p in perm)


def _heading_key(text: str) -> str:
    """The key of a plain line read as a heading: the whole line, or what stands before its colon."""
    head = text.split(":", 1)[0] if ":" in text[:24] else text
    return _fold(title_letters(head)) if len(head.split()) <= 5 else ""


def split_anchored(
    spec: WorkSpec, lines: list[Line], toc: dict[int, TocEntry], counters: Counters
) -> tuple[list[RawArticle], dict[str, Any]]:
    cfg = spec.cfg
    sid = cfg["shamela_id"]
    arts, sections, stray = _articles(spec, toc)
    counters.add("toc-entry-not-a-heading", len(stray))
    by_id = {a.toc_id: (i, a) for i, a in enumerate(arts)}
    group_heads = _group_heads(arts) if cfg.get("title_style") == "muhkam" else {}
    drop_re = re.compile(cfg["drop_lines"]) if cfg.get("drop_lines") else None
    drop_rule = cfg.get("drop_lines_rule", "lines-dropped")
    section_re = re.compile(cfg["section_lines"]) if cfg.get("section_lines") else None
    out: list[RawArticle] = []
    not_found: list[str] = []
    anchors_in_text: list[str] = []
    found_by_line = 0
    group_spelled = 0
    group_unspelled: list[str] = []
    k = 0
    skipped = 0
    current: _Open | None = None
    used_refs: set[str] = set()

    def close() -> None:
        nonlocal current, group_spelled
        if current is None:
            return
        body, ref = assemble(current.lines, counters, current.first_text)
        a = current.art
        heads: list[str] | None = list(a.heads) or None
        if body.startswith(":"):  # «(مقلوبه)⏎: [ول د] ولدته…»: the colon after an untagged heading
            body = body[1:].lstrip()
            counters.add("heading-separator-dropped")
        if a.toc_id in group_heads or (a.toc_id < 0 and a.unread):
            perms = list(
                group_heads.get(a.toc_id) or dict.fromkeys("".join(p) for p in permutations(a.group or ""))
            )
            lab = _LABEL.match(body)
            label = title_letters(lab.group(1)) if lab else ""
            if label and 2 <= len(label) <= 5 and _ONLY_LETTERS.match(label):
                # the editor's label of the permutation at the article's start («[ن أم] نَأَمَ…»)
                group_spelled += 1
                heads = [label]
            else:
                rest = body[lab.end() :] if lab else body
                first = rest.split(maxsplit=1)[0] if rest.strip() else ""
                hit = [p for p in perms if _spelled(first, p)]
                if len(hit) == 1:
                    group_spelled += 1
                    heads = hit
                else:
                    # neither the editor's label nor the first word says which: the letters as the title prints them
                    group_unspelled.append(a.title)
                    heads = [a.group] if a.group else None
        if cfg.get("title_style") == "basira":
            heads = [a.headword]
        out.append(RawArticle(a.headword, body, ref, current.source_ref, None, heads))
        current = None

    def open_at(j: int, line: Line, n: int, rest: str) -> None:
        nonlocal k, current
        # a bracketed heading broken over the lines («[⏎ي هـ ه⏎ـ]»): its brackets go with the heading
        if current is not None:
            while current.lines and not current.lines[-1].text.strip():
                current.lines.pop()
            if current.lines and current.lines[-1].text.strip() in ("[", "("):
                current.lines.pop()
                counters.add("heading-separator-dropped:bracket")
        m = _CLOSING.match(rest)
        if m:
            rest = rest[m.end() :]
            counters.add("heading-separator-dropped:bracket")
        close()
        not_found.extend(x.title for x in arts[k:j])
        k = max(k, j + 1)
        a = arts[j]
        ref = f"shamela:{sid}:toc-{a.toc_id}"
        if ref in used_refs:  # an anchor met twice: the second article gets an address of its own
            counters.add("toc-anchor-met-twice")
            ref = f"shamela:{sid}:page-{line.page.shamela_page_id}:line-{n}"
        used_refs.add(ref)
        current = _Open(a, ref)
        if rest.strip():
            current.lines.append(line)
            current.first_text = rest

    for n, line in enumerate(lines):
        text = line.text
        if not text.strip():
            if current is not None:
                current.lines.append(line)
            continue
        sl = line.span_line
        if sl is not None and sl.toc_id in sections:
            close()
            counters.add("front-matter-skipped:section-headings")
            continue
        if section_re and section_re.match(text.strip()):
            close()
            counters.add("front-matter-skipped:section-headings")
            continue
        if drop_re and drop_re.match(text.strip()):
            counters.add(drop_rule)
            continue
        # a line opening with an article's anchor
        lead = line.spans[0] if line.spans else None
        before = text[: lead.start] if lead is not None else ""
        if (
            lead is not None
            and lead.toc_id in by_id
            and (
                _LEAD_OK.match(before)
                or (before == "و" and lead.text.strip() == arts[by_id[lead.toc_id][0]].title)
            )
        ):
            if before == "و":  # «و<span>مقلوبه ش ي ط</span>»: a stray letter typed before the heading
                counters.add("heading-separator-dropped:stray-letter")
            # two anchors nested on one heading («<span><span>ش ط ط</span></span>»): one article, both consumed
            j = max(by_id[sp.toc_id][0] for sp in line.spans if sp.start == lead.start and sp.toc_id in by_id)
            rest = text[lead.start + len(lead.text) :]
            m = _HEAD_PREFIX.match(lead.text)
            if m and lead.text[m.end() :].strip():  # the anchor runs on into the article's first words
                rest = lead.text[m.end() :] + rest
                counters.add("heading-separator-dropped")
            if rest.lstrip().startswith(":"):
                rest = rest.lstrip()[1:]
                counters.add("heading-separator-dropped")
            open_at(j, line, n, rest)
            continue
        # an anchor set inside the words: ignored, its text kept
        for sp in line.spans:
            if sp.toc_id in by_id and sp is not lead:
                anchors_in_text.append(arts[by_id[sp.toc_id][0]].title)
        # a plain line that is the next expected heading (its anchor misplaced)
        if len(text.strip()) <= 40:
            key = _heading_key(text.strip())
            window = [i for i in range(k, min(k + LOOKAHEAD, len(arts))) if key and arts[i].key == key]
            # only a heading the window names once («(مقلوبه)» names every bare «مقلوبه»: not this way)
            hit = window[0] if len(window) == 1 else None
            if hit is not None:
                j = hit
                rest = text.split(":", 1)[1] if ":" in text[:24] else ""
                found_by_line += 1
                counters.add("heading-line-without-anchor")
                open_at(j, line, n, rest)
                continue
        # al-Muḥkam: a permutation's heading the typist did not tag («(مقلوبه)», «مقلوبه: (ر ش و)»)
        um = _UNTAGGED_MAQLUB.match(strip_marks(text).strip())
        if current is not None and current.art.group and um is not None:
            m = um
            letters = title_letters(m.group(1) or "")
            g = current.art.group
            syn = _Article(
                -n - 1, text.strip(), "", text.strip(), (letters,) if letters else (), g, not letters
            )
            close()
            current = _Open(syn, f"shamela:{sid}:page-{line.page.shamela_page_id}:line-{n}")
            counters.add("heading-line-without-anchor:permutation")
            continue
        if current is not None:
            current.lines.append(line)
        else:
            skipped += len(text)
    close()
    not_found.extend(x.title for x in arts[k:])
    counters.add("front-matter-skipped:chars", skipped)
    counters.add("toc-heading-not-found", len(not_found))
    extra: dict[str, Any] = {
        "expected_articles": len(arts),
        "toc_headings_not_found": not_found,
        "toc_anchors_inside_text": len(anchors_in_text),
        "headings_found_by_line": found_by_line,
    }
    if group_heads:
        extra["groups_filed_by_first_word"] = group_spelled
        extra["groups_not_spelled_by_first_word"] = group_unspelled
    return out, extra

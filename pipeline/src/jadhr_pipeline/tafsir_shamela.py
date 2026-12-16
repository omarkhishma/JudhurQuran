"""Tafsir works read from the pinned Shamela 4 dataset (AuthenticIlm/Shamela4_Full_DB), keyed by verse (D-TAF1).

Two shapes, each tied to the Quran only by the book's own text, never by a guess:

- ``verse_blocks`` (al-Wāḥidī's al-Wasīṭ): the author quotes a run of verses whole — each verse closed by its number
  «﴿n﴾» — and the edition's reference follows («[البقرة: ٦-٧]»); his commentary on them runs to the next such block.
  A block counts only inside its own sūra's section and only where it continues the sūra: a quotation of another place
  (no numbers inside, another sūra, or a range already passed) is commentary, not a block. What stands between a
  sūra's heading and its first block (its place of revelation, the reports on its merits) opens its first passage.
- ``cited_verses`` (al-Saʿdī's al-Qawāʿid al-ḥisān): a book of rules, not a commentary in the Quran's order. Each rule
  is tied to every verse it quotes with the edition's reference, and to nothing else; a reference whose quotation is
  not in the verse it names is left out and counted.

The text is the edition's typing as the dataset gives it: the title markup is lifted (the heading's words stay), lines
are kept, and the editor's footnotes — a field of their own in the dataset — are left out with their markers in the
text (D22). Nothing else is changed.
"""

from __future__ import annotations

import difflib
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

from jadhr_arabic import normalize

from .ecosystem.commentary import _surah_of, surah_names

_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")
_TITLE = re.compile(r'<span data-type="title" id=toc-\d+>(.*?)</span>', re.S)
# a quotation and the edition's reference after it: ﴿…﴾ [البقرة: ٦-٧]; the quotation may hold verse numbers ﴿n﴾
_QUOTE_REF = re.compile(
    r"﴿((?:[^﴿﴾]|﴿[٠-٩]+﴾)*)﴾\s*\[([^\[\]:]{1,30}?)\s*:\s*([٠-٩0-9]+)(?:\s*[-–]\s*([٠-٩0-9]+))?\s*\]"
)
# a reference on its own (al-Qawāʿid): [الفرقان:٣٣], [البقرة: ١٨٥-١٨٦], [آل عمران: ٧، ٨]
_REF = re.compile(r"\[([^\[\]:]{1,30}?)\s*:\s*([٠-٩0-9][٠-٩0-9\s،,\-–]*)\]")
_VERSE_NO = re.compile(r"﴿([٠-٩]+)﴾")


def _int(s: str) -> int:
    return int(s.translate(_DIGITS))


def read_book(folder: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """The book's pages in reading order and its table of contents, as the dataset gives them."""
    pages = [
        json.loads(line) for line in (folder / "pages.jsonl").read_text(encoding="utf-8").splitlines() if line
    ]
    pages.sort(key=lambda p: p["sequence_num"])
    toc = [
        json.loads(line) for line in (folder / "toc.jsonl").read_text(encoding="utf-8").splitlines() if line
    ]
    return pages, toc


_FOOTNOTE = re.compile(r"\(([٠-٩0-9]{1,3})\)")


def page_text(page: dict[str, Any], counts: Counter[str]) -> str:
    """A page's body with its line breaks, without the editor's footnote markers where the page has footnotes."""
    body = (page.get("body") or "").replace("\r\n", "\n").replace("\r", "\n")
    notes = page.get("footnotes")
    if notes:
        numbers = {m.group(1) for m in _FOOTNOTE.finditer(notes.replace("\r", "\n"))}
        counts["footnotes"] += len(numbers)

        def drop(m: re.Match[str]) -> str:
            if m.group(1) in numbers:
                counts["footnote_markers"] += 1
                return ""
            return m.group(0)

        body = _FOOTNOTE.sub(drop, body)
        body = re.sub(r"[ \t]+([.،؛:?؟!])", r"\1", body)
    return body


# how a sentence, a quotation or a report ends: a page that ends otherwise runs on into the next
_ENDS = re.compile(r"[.؟?!:»\"﴾\])،؛]\s*$|ﷺ\s*$")


def join_pages(pages: list[dict[str, Any]], counts: Counter[str]) -> str:
    """The book's text in reading order. A printed page ends wherever the print ran out, half the time inside a
    sentence: there the next page runs on after a space; a page that ends a sentence, or a page that opens with a
    heading, keeps its own line (the typing's lines inside a page are kept as they are)."""
    parts: list[str] = []
    for p in pages:
        t = page_text(p, counts)
        if parts:
            parts.append("\n" if _ENDS.search(parts[-1][-40:]) or t.lstrip().startswith("<span") else " ")
        parts.append(t)
    return "".join(parts)


def _clean(text: str) -> str:
    """The title markup lifted, its words kept; blank runs and trailing spaces of lines tidied."""
    text = _TITLE.sub(lambda m: m.group(1), text)
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _surah_heading(title: str, names: dict[str, int]) -> int | None:
    """The sūra a heading names, also where the book writes «تفسير سورة حم المؤمن» or «سورة محمد ﷺ» — «حم السجدة»
    and «حم عسق» being names of their own."""
    title = title.replace("ﷺ", " ")
    return _surah_of(title, names) or _surah_of(re.sub(r"\bحم\s+(?=\S)", " ", title), names)


def _surah_ref(name: str, names: dict[str, int]) -> int | None:
    """The sūra a reference names: «[البقرة: ٦]» and «[سورة البقرة: ٢٨٢-٢٨٣]» alike."""
    return _surah_heading("سورة " + re.sub(r"^\s*سورة\s+", "", name), names)


# how the author brings in the verses he comments on, at the end of what stands before them on their line: nothing,
# «التفسير», the basmala opening a sūra, «قوله:» (also «… إلى قوله:», after a skipped run he calls clear), «فقال:»
# after his account of what the verses answer, «فأنزل الله:». A verse quoted after anything else («ثم يقول:» in a
# report, «كقوله:» in an argument) is not a lemma. Matched on the normalised line («تعالى» reads «تعالي»).
_LEMMA = re.compile(
    r"(?:^|[\s:،.])(?:التفسير|بسم الله الرحمن الرحيم|و?قوله(?: تعالي| عز وجل| جل وعز)?|فقال(?: تعالي)?"
    r"|فانزل الله(?: تعالي| عز وجل)?|الي قوله(?: تعالي)?|فهو قوله|فذلك قوله|وهو قوله)\s*:?$|^$"
)


def _lemma_position(text: str, at: int) -> bool:
    line = text[text.rfind("\n", 0, at) + 1 : at]
    return bool(_LEMMA.search(normalize(line).strip()))


def _whole(quote: str, verses_text: str) -> bool:
    """The quotation holds the verses whole (their letters, the typing's spelling aside), not a phrase of them; it may
    run on a little — the basmala before a sūra's first verse, the end of the verse before — but not be a sentence that
    merely contains them."""
    q = _letters(_VERSE_NO.sub(" ", quote))
    if not verses_text or len(q) < 0.9 * len(verses_text) or len(q) > 1.3 * len(verses_text) + 25:
        return False
    sm = difflib.SequenceMatcher(None, q, verses_text, autojunk=False)
    return sum(b.size for b in sm.get_matching_blocks()) >= 0.9 * len(verses_text)


_OPENERS = "﴿﴾[]"  # where a quotation opens: its bracket, or a bracket the typing reversed or mistyped


def _numbered_runs(
    text: str, start: int, end: int, surah: int, letters: dict[tuple[int, int], str]
) -> list[tuple[int, int, int]]:
    """(offset, first, last) for every run of this sūra's verses quoted whole, each closed by its number «﴿n﴾», numbers
    rising by one. The numbers decide, not the brackets around them, which the typing sometimes reverses («﴾ … ﴿»),
    mistypes («] … ﴾») or follows with no reference."""
    runs: list[tuple[int, int, int]] = []
    run: list[int] = []  # [offset, first, last, end of last marker]
    for m in _VERSE_NO.finditer(text, start, end):
        n = _int(m.group(1))
        key = (surah, n)
        if key not in letters:
            run = _close(run, runs)
            continue
        if run and n == run[2] + 1 and _whole(text[run[3] : m.start()], letters[key]):
            run[2], run[3] = n, m.end()
            continue
        run = _close(run, runs)
        # the quotation's bracket (a page may end inside a verse, so a line break is tried only after it)
        for openers in (_OPENERS, "\n"):
            opener = max(text.rfind(c, start, m.start()) for c in openers)
            if opener >= start and _whole(text[opener + 1 : m.start()], letters[key]):
                run = [opener, n, n, m.end()]
                break
    _close(run, runs)
    return runs


def _close(run: list[int], runs: list[tuple[int, int, int]]) -> list[int]:
    if run:
        runs.append((run[0], run[1], run[2]))
    return []


def _walk(
    candidates: list[tuple[int, int, int]],
    openings: list[tuple[int, int, int]],
    surah: int,
    count: int,
    report: dict[str, Any],
) -> list[tuple[int, int, int, int]]:
    """The blocks of one sūra in the book's order: each candidate that carries the sūra on from the verse due next; a
    quotation of verses already passed is the commentary quoting them again. Where a verse is still missing when the
    next block comes, the first lemma quoting its opening between the two closes the gap."""
    blocks: list[tuple[int, int, int, int]] = []
    expected = 1
    for k, (off, first, last) in enumerate(candidates):
        if last < expected or last > count:
            continue
        if first > expected and any(f <= expected <= la for _, f, la in candidates[k + 1 :]):
            continue  # a later verse quoted inside the commentary: the block for the verse due next comes after it
        first = max(first, expected)
        while first > expected:
            prev = blocks[-1][0] if blocks else -1
            opening = next((o for o in openings if prev < o[0] < off and o[1] == expected), None)
            if opening is None:
                break
            blocks.append((opening[0], surah, expected, expected))
            report["skipped"]["filled_by_an_opening_lemma"] += 1
            expected += 1
        if first > expected:
            report.setdefault("gaps", []).append(f"{surah}:{expected}-{first - 1}")
        blocks.append((off, surah, first, last))
        expected = last + 1
    while expected <= count:
        prev = blocks[-1][0] if blocks else -1
        opening = next((o for o in openings if prev < o[0] and o[1] == expected), None)
        if opening is None:
            report.setdefault("gaps", []).append(f"{surah}:{expected}-{count}")
            break
        blocks.append((opening[0], surah, expected, expected))
        report["skipped"]["filled_by_an_opening_lemma"] += 1
        expected += 1
    return blocks


def verse_blocks(
    pages: list[dict[str, Any]], verses: dict[tuple[int, int], str], surahs: list[dict[str, Any]]
) -> tuple[list[tuple[int, int, int, str]], dict[str, Any]]:
    """(sūra, first verse, last verse, text) for each block of verses the author comments on (al-Wasīṭ). ``verses``
    holds each verse's plain text: a block is a quotation of whole verses, which a phrase quoted in the commentary
    is not."""
    names = surah_names(surahs)
    letters = {k: _letters(v) for k, v in verses.items()}
    counts_by_surah = {s["number"]: s["verse_count"] for s in surahs}
    counts: Counter[str] = Counter()
    text = join_pages(pages, counts)

    # the sūras' sections, from the book's own headings («سورة البقرة», «تفسير سورة المسد»)
    sections: list[tuple[int, int]] = []  # (offset, sūra)
    subheads: list[tuple[int, str]] = []
    for m in _TITLE.finditer(text):
        s = _surah_heading(m.group(1), names)
        if s is not None and (not sections or s != sections[-1][1]):
            sections.append((m.start(), s))
        elif s is None:
            subheads.append((m.start(), normalize(m.group(1)).strip()))
    report: dict[str, Any] = {"sections": len(sections), "skipped": Counter()}
    blocks: list[tuple[int, int, int, int]] = []  # (offset, sūra, first, last)
    for i, (start, surah) in enumerate(sections):
        end = sections[i + 1][0] if i + 1 < len(sections) else len(text)
        inside = [(o, t) for o, t in subheads if start < o < end]
        candidates: list[tuple[int, int, int]] = []
        # al-Fātiḥa's own headings: «القول في آية التسمية» is the basmala, its first verse; his commentary on the rest
        # opens at «وأما التفسير», after the reports on the sūra's merits, which quote its verses whole
        basmala = next((o for o, t in inside if "التسميه" in t), None)
        if surah == 1 and basmala is not None:
            candidates.append((basmala, 1, 1))
        begin = next((o for o, t in inside if t in ("واما التفسير", "التفسير")), start)
        candidates += _numbered_runs(text, begin, end, surah, letters)
        # verses quoted whole without their numbers, where the author's lemmas stand (_LEMMA); and, kept apart, a lemma
        # that quotes only the opening of the verse due next («﴿هذا بلاغ للناس﴾ [إبراهيم: ٥٢]») — taken only where no
        # whole quotation of that verse follows, to close a gap
        openings: list[tuple[int, int, int]] = []
        for m in _QUOTE_REF.finditer(text, begin, end):
            if _VERSE_NO.search(m.group(1)) or _surah_ref(m.group(2), names) != surah:
                continue
            first, last = _int(m.group(3)), _int(m.group(4) or m.group(3))
            keys = [(surah, a) for a in range(first, last + 1)]
            if first > last or not all(k in letters for k in keys) or not _lemma_position(text, m.start()):
                continue
            whole_text = "".join(letters[k] for k in keys)
            if _whole(m.group(1), whole_text):
                candidates.append((m.start(), first, last))
            elif first == last:
                q = _letters(m.group(1))
                if len(q) >= 8 and whole_text.startswith(q):
                    openings.append((m.start(), first, last))
        found = _walk(sorted(candidates), sorted(openings), surah, counts_by_surah[surah], report)
        if begin != start:
            # the block after «وأما التفسير» opens at that heading, which would otherwise close the basmala's passage
            k = next((k for k, b in enumerate(found) if b[0] >= begin), None)
            if k is not None:
                found[k] = (begin, *found[k][1:])
        blocks += found

    out: list[tuple[int, int, int, str]] = []
    section_starts = {s: off for off, s in sections}
    for j, (off, surah, first, last) in enumerate(blocks):
        # a sūra's first passage opens at its heading: its place of revelation, its merits, «التفسير»
        begin = section_starts[surah] if j == 0 or blocks[j - 1][1] != surah else off
        stop = blocks[j + 1][0] if j + 1 < len(blocks) else len(text)
        nxt = next((o for o, s in sections if o > off), None)
        if nxt is not None and nxt < stop:
            stop = nxt  # the next sūra's heading closes this one
        out.append((surah, first, last, _clean(text[begin:stop])))
    out = _close_gaps(out, names, report)
    report["skipped"] = dict(report["skipped"])
    report["blocks"] = len(out)
    report["verses_covered"] = sum(b - a + 1 for _, a, b, _ in out)
    report["footnotes_removed"] = counts["footnotes"]
    return out, report


def _cited(passage: str, surah: int, names: dict[str, int]) -> set[int]:
    """The verses of ``surah`` a passage names by the edition's references."""
    out: set[int] = set()
    for m in _REF.finditer(passage):
        if _surah_ref(m.group(1), names) == surah:
            for a, b in _refs(m.group(2)):
                out.update(range(a, b + 1))
    return out


def _close_gaps(
    out: list[tuple[int, int, int, str]], names: dict[str, int], report: dict[str, Any]
) -> list[tuple[int, int, int, str]]:
    """A verse left between two blocks is one the author comments on phrase by phrase without quoting it whole first:
    the passage that names every verse of the gap by its reference — the one before, else the one after — is its
    commentary and takes it. A gap no passage names stays a gap (the author passed over it), listed in the report."""
    gaps = report.pop("gaps", [])
    result = list(out)
    left: list[str] = []
    for g in gaps:
        s, span = g.split(":")
        surah, (a0, a1) = int(s), map(int, span.split("-"))
        want = set(range(a0, a1 + 1))
        i_prev = next((i for i, b in enumerate(result) if b[0] == surah and b[2] == a0 - 1), None)
        i_next = next((i for i, b in enumerate(result) if b[0] == surah and b[1] == a1 + 1), None)
        if i_prev is not None and want <= _cited(result[i_prev][3], surah, names):
            p = result[i_prev]
            result[i_prev] = (p[0], p[1], a1, p[3])
            report["skipped"]["gap_named_in_the_passage_before"] += a1 - a0 + 1
        elif i_next is not None and want <= _cited(result[i_next][3], surah, names):
            n = result[i_next]
            result[i_next] = (n[0], a0, n[2], n[3])
            report["skipped"]["gap_named_in_the_passage_after"] += a1 - a0 + 1
        else:
            left.append(g)
    if left:
        report["gaps"] = left
    return result


def _refs(spec: str) -> list[tuple[int, int]]:
    """'١٨٥-١٨٦' → [(185, 186)]; '٧، ٨' → [(7, 7), (8, 8)]."""
    out = []
    for part in re.split(r"[،,]", spec):
        part = part.strip()
        if not part:
            continue
        m = re.fullmatch(r"([٠-٩0-9]+)(?:\s*[-–]\s*([٠-٩0-9]+))?", part)
        if not m:
            return []
        a = _int(m.group(1))
        out.append((a, _int(m.group(2)) if m.group(2) else a))
    return out


def _letters(s: str) -> str:
    return re.sub(r"[^ء-ي]", "", normalize(s))


# the edition's other ways of writing a reference: «[المعارج من ١٩: ٢١]», «[الشمس من ١٨:١٥]» (a run, its ends
# either way round); and a name that lost its first letter, «[لأعراف: ٢٠٥]»
_FROM_TO = re.compile(r"^(.*?)\s+من\s*([٠-٩0-9]+)$")


def _reference(name: str, spec: str, names: dict[str, int]) -> tuple[int | None, list[tuple[int, int]]]:
    m = _FROM_TO.match(name.strip())
    if m:
        a, b = (
            sorted((_int(m.group(2)), _int(spec.strip())))
            if re.fullmatch(r"\s*[٠-٩0-9]+\s*", spec)
            else (0, 0)
        )
        name, spans = m.group(1), ([(a, b)] if a else [])
    else:
        spans = _refs(spec)
    surah = _surah_ref(name, names)
    if surah is None and name.strip().startswith("ل"):
        surah = _surah_ref("ا" + name.strip(), names)
    return surah, spans


def _quotation_before(body: str, at: int) -> tuple[int, str] | None:
    """The quotation a reference closes («﴿…﴾ [البقرة: ٢]»): where it opens and its words, back to its opening
    bracket, a verse number «﴿n﴾» inside it not taken for that bracket."""
    before = body[:at].rstrip()
    if not before.endswith("﴾"):
        return None
    i = len(before) - 1
    while True:
        i = before.rfind("﴿", 0, i)
        if i < 0:
            return None
        if not re.match(r"﴿[٠-٩]+﴾", before[i:]):
            return i, before[i + 1 : -1]


def _fragments(quote: str) -> list[str]:
    """The pieces of a quotation the author shortens («… ـ إلى قوله تعالى: …», «ـ الآية», «*» between verses)."""
    q = _VERSE_NO.sub(" * ", quote)
    q = re.sub(r"ـ?\s*(?:إلى|الى) قوله(?: تعالى)?\s*:?|ـ?\s*الآية|\.\.\.|…", " * ", q)
    return [f for f in (_letters(x) for x in q.split("*")) if len(f) >= 4]


def _quoted_in(quote: str, verse_letters: str) -> bool:
    """Each piece of the quotation stands in the verses, the typing's spelling aside (السماوات/السموات, الزنى/الزنا)."""
    pieces = _fragments(quote)
    if not pieces:
        return False
    for f in pieces:
        if f in verse_letters:
            continue
        sm = difflib.SequenceMatcher(None, f, verse_letters, autojunk=False)
        a = sm.find_longest_match(0, len(f), 0, len(verse_letters))
        window = verse_letters[max(0, a.b - a.a - 3) : a.b - a.a + len(f) + 3]
        same = sum(
            b.size for b in difflib.SequenceMatcher(None, f, window, autojunk=False).get_matching_blocks()
        )
        if same < 0.85 * len(f):
            return False
    return True


Cited = dict[
    tuple[int, int], list[tuple[int, int]]
]  # a verse → where the section cites it: (start, end) in its text


def cited_verses(
    pages: list[dict[str, Any]], verses: dict[tuple[int, int], str], surahs: list[dict[str, Any]]
) -> tuple[list[tuple[str, Cited, str]], dict[str, Any]]:
    """(heading, cited verses with where each is cited, text) for each section of a rules book (al-Qawāʿid
    al-ḥisān). ``verses`` holds each verse's plain text, to check that the quotation before a reference is in the
    verse it names; where it is not, but stands in exactly one verse of the same sūra, the edition's number slipped
    and the quotation decides. A citation's place runs from its quotation's opening bracket to the reference's end."""
    names = surah_names(surahs)
    letters = {k: _letters(v) for k, v in verses.items()}
    by_surah: dict[int, list[int]] = {}
    for s, a in letters:
        by_surah.setdefault(s, []).append(a)
    counts: Counter[str] = Counter()
    text = join_pages(pages, counts)
    heads = list(_TITLE.finditer(text))
    report: Counter[str] = Counter()
    corrected: list[str] = []
    out: list[tuple[str, Cited, str]] = []
    for i, h in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
        body = _clean(text[h.end() : end])
        cited: Cited = {}
        for m in _REF.finditer(body):
            report["references"] += 1
            surah, spans = _reference(m.group(1), m.group(2), names)
            if surah is None or not spans:
                report["unresolved"] += 1
                continue
            keys = [(surah, a) for a0, b0 in spans for a in range(a0, b0 + 1)]
            if not all(k in letters for k in keys):
                report["no_such_verse"] += 1
                continue
            found = _quotation_before(body, m.start())
            opens, quote = found if found else (m.start(), None)
            if quote is not None and not _quoted_in(quote, "".join(letters[k] for k in keys)):
                before = [(surah, keys[0][1] - 1)] if (surah, keys[0][1] - 1) in letters else []
                if before and _quoted_in(quote, "".join(letters[k] for k in before + keys)):
                    # the quotation runs from the verse before, and the reference names only where it ends
                    report["quotation_from_the_verse_before"] += 1
                    keys = before + keys
                else:
                    elsewhere = [a for a in by_surah[surah] if _quoted_in(quote, letters[(surah, a)])]
                    if len(elsewhere) != 1:
                        report["quotation_not_in_verse"] += 1
                        continue
                    corrected.append(f"{m.group(0).strip()} → {surah}:{elsewhere[0]}")
                    keys = [(surah, elsewhere[0])]
            for k in keys:
                cited.setdefault(k, []).append((opens, m.end()))
        heading = _clean(h.group(1))
        out.append((heading, cited, body))
        report["sections"] += 1
        report["sections_citing"] += bool(cited)
    result: dict[str, Any] = dict(report)
    result["references_corrected_by_their_quotation"] = corrected
    result["verses_covered"] = len({k for _, c, _ in out for k in c})
    result["footnotes_removed"] = counts["footnotes"]
    result["footnote_markers_removed"] = counts["footnote_markers"]
    return out, result

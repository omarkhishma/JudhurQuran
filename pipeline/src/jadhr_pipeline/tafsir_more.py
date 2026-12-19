"""Four more tafsirs of the owner's method, each tied to the verses by its source's own structure (the owner's
decision of 2026-12-16, research 29):

- ``quranpedia`` (Ibn ʿĀshūr's al-Taḥrīr wa-l-tanwīr, Darwaza's al-Tafsīr al-ḥadīth): Quranpedia's dumps carry the
  printed pages, each filed under the verses it comments on. The pages are put back in the book's order and each run
  of verses is cut where the edition heads it («[سورة البقرة (٢) : الآيات ١ الى ٥]») to the next heading; a sūra's
  introduction, from its title to its first heading, opens that heading's passage. The pages' HTML is lifted to text
  (a line break for ``<br>``, a centred heading on its own line, a poem's hemistichs apart by an em space), a page
  that ends inside a sentence runs on after a space, and the notes the print sets at a page's foot go to the passage
  that holds their mark, their numbers staying in the text.
- ``zilal`` (Sayyid Quṭb's Fī ẓilāl al-Qurʾān): the lessons as the segmented edition gives them, each over its run of
  verses; a sūra's introduction opens its first lesson's passage.
- ``openiti_citations`` (Ibn Taymiyya's Daqāʾiq al-tafsīr, as far as its digital text goes): a compilation whose
  digital text holds only part of the print and no verse headings; each section (between the file's headings) stands
  under every verse it quotes in braces «{…}», resolved by the Quran's text (relations.quran.QuranIndex: only a
  quotation that stands in one place), with the place it quotes it kept — as al-Qawāʿid al-ḥisān is (D-TAF1).

Nothing of the authors' words is changed; what is left out (the edition's headings, which the site shows as the
passage's verses, a digital preparer's additions and notes, indexes, a volume's closing line) is counted in the
report.
"""

from __future__ import annotations

import difflib
import gzip
import html
import json
import re
from collections import Counter
from itertools import pairwise
from pathlib import Path
from typing import Any

from .ecosystem.commentary import _surah_of
from .relations.openiti import clean as openiti_clean
from .relations.quran import QuranIndex

# a page that ends on one of these ends a sentence; otherwise the next page runs on after a space (as al-Wasīṭ's)
from .tafsir_shamela import _ENDS, _letters

Row = tuple[
    int, int, int, str | None, str, str | None, list[list[int]] | None
]  # sūra, from, to, heading, text, notes, marks

_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def html_text(h: str) -> str:
    """Quranpedia's page HTML as text: tags lifted, their words kept."""
    t = h.replace("\r\n", "\n").replace("\r", "\n")
    # a poem: each line on its own, the two hemistichs apart by an em space (as the books show a half-verse)
    t = re.sub(r"<table[^>]*>", "\n", t)
    t = re.sub(r"</table>", "\n", t)
    t = re.sub(r"</td>\s*<td[^>]*>", " ", t)
    t = re.sub(r"</?tr[^>]*>|</?td[^>]*>|</?tbody[^>]*>", "\n", t)
    t = re.sub(r"<p[^>]*>", "\n", t)
    t = re.sub(r"</p>", "\n", t)
    t = re.sub(r"<br\s*/?>", "\n", t)
    t = re.sub(r"</?div[^>]*>", "\n", t)
    t = re.sub(r"<[^>]+>", "", t)
    t = html.unescape(t)
    t = re.sub(r"[ \t]+\n", "\n", t)
    t = re.sub(r"\n[ \t]+", "\n", t)
    t = re.sub(r"\n{2,}", "\n", t)
    return t.strip()


# the edition's heading over each run of verses: «[سورة البقرة (٢) : الآيات ١ الى ٥]», «[سُورَة يُونُس (١٠) : آيَة ٤٥]»
_HEAD = re.compile(r"\[\s*سُ?ورَ?ةُ?\s+[^\]\(\n]{1,40}?\(\s*(?P<s>[٠-٩]+)\s*\)\s*:\s*(?P<spec>[^\]\n]{1,40})\]")
# a sūra's title, where its introduction begins: «٢- سُورَةُ الْبَقَرَةِ» (Ibn ʿĀshūr), «سورة العلق», «(سورة البقرة)
# بِسْمِ اللَّهِ…» (Darwaza); a basmala on the line before belongs to it
_TITLE = re.compile(
    r"(?m)^(?:(?P<n>[٠-٩]+)-\s*)?\(?سُ?ورَ?ةُ?\s+(?P<name>[^\n()٠-٩0-9]{1,30}?)\)?(?:\s+بِسْمِ[^\n]*)?[ \t]*$"
)
_BASMALA = re.compile(r"(?m)^\(?بِ?سْ?مِ?\s+[^\n]{0,40}\)?[ \t]*\n\Z")
# the print's verse numbers set before a block («[٤٦]», «[١٦١- ١٦٣]», «[١٧٥، ١٧٦]»), and a volume's closing line
_BLOCK_NO = re.compile(r"\n\[[٠-٩]+(?:\s*[-،و]\s*[٠-٩]+)*\]\s*\Z")
_VOLUME_END = re.compile(r"(?m)^\[تمّ? بتوفيق الله[^\]\n]*\][ \t]*$")
# what others set in the book: Darwaza's heirs' note on the revised edition they had printed («ورثة المرحوم …»), and
# a title page's rights line where the dump carries one inside Ibn ʿĀshūr's text («حُقُوق الطَّبْع مَحْفُوظَة ١٤٢٠ هـ…»)
_OTHERS_NOTE = re.compile(r"^(?:«ورثة المرحوم .*»\.?|حقوق الطبع محفوظة .{0,60})$")
_MARKS = re.compile(r"[\u064B-\u0652\u0670]")


def _without_others(body: str) -> tuple[str, int]:
    """The page without the lines others set in it (read without their vowel marks)."""
    lines = body.split("\n")
    kept = [line for line in lines if not _OTHERS_NOTE.match(_MARKS.sub("", line).strip())]
    return "\n".join(kept), len(lines) - len(kept)


_NOTE = re.compile(r"(?m)^\(([٠-٩]+)(?:[،,]\s*[٠-٩]+)*\)")


def _split_notes(item_html: str, print_notes: str, counts: Counter[str]) -> tuple[str, str]:
    """(body HTML, the print's notes as text). Ibn ʿĀshūr's print sets its notes under a rule («_________»),
    Darwaza's in the page's note block; notes of the other kind are a digital editor's and are left out (D22)."""
    div = ""
    m = re.search(r'<div class="foot-notes">(.*?)</div>\s*\Z', item_html, re.S)
    if m:
        div = html_text(m.group(1))
        item_html = item_html[: m.start()]
    rule = ""
    m = re.search(r"_{5,}", item_html)
    if m:
        rule = html_text(item_html[m.end() :])
        item_html = item_html[: m.start()]
    kept, dropped = (rule, div) if print_notes == "rule" else (div, rule)
    if dropped:
        counts["editor_notes_dropped"] += 1
    return item_html, kept


def _pages(data: dict[str, Any], counts: Counter[str]) -> list[str]:
    """The dump's printed pages (HTML) in the book's order. Where each (volume, page) holds one text the pages are
    sorted by it (Darwaza's, printed in the order of revelation); where the dump numbers every volume's pages alike
    (Ibn ʿĀshūr's, in the mushaf's order) they are read verse by verse, each page once, and a run of pages filed under
    a verse it does not belong to (the first volume's front pages under 108:2) is put before the first page."""
    entries = sorted(data["ayahs"], key=lambda e: (int(e["surah"]), int(e["ayah"])))
    by_key: dict[tuple[int, int], set[str]] = {}
    numbered = True
    for e in entries:
        for c in e["content"]:
            if c.get("page") is None:
                numbered = False
            else:
                by_key.setdefault((int(c["part"]), int(c["page"])), set()).add(c["text"])
    if numbered and all(len(v) == 1 for v in by_key.values()):
        counts["read_by_volume_and_page"] = 1
        return [next(iter(by_key[k])) for k in sorted(by_key)]
    stream: list[tuple[int, str]] = []
    seen: set[str] = set()
    for e in entries:
        for c in e["content"]:
            if c["text"] in seen:
                continue
            seen.add(c["text"])
            if c.get("page") is None:
                # a page with no printed number: what the digital edition's preparer added («ليست في المطبوع»)
                counts["unprinted_pages_dropped"] += 1
                continue
            stream.append((int(c["page"]), c["text"]))
    # a run that leaves the page sequence and jumps back to where it left is filed out of place; a volume that
    # starts again at page 5 runs on page after page and never jumps back
    out: list[tuple[int, str]] = []
    moved: list[tuple[int, str]] = []
    i = 0
    while i < len(stream):
        page = stream[i][0]
        if out and page < out[-1][0] - 1:
            last = out[-1][0]
            j = i + 1
            while j < min(len(stream), i + 400) and not (
                last < stream[j][0] <= last + 2 and stream[j][0] != stream[j - 1][0] + 1
            ):
                j += 1
            if j < min(len(stream), i + 400):
                moved += stream[i:j]
                i = j
                continue
        out.append(stream[i])
        i += 1
    counts["pages_put_back_in_front"] = len(moved)
    return [t for _, t in moved + out]


_AR_DIGITS = str.maketrans("0123456789", "٠١٢٣٤٥٦٧٨٩")
_NOTE_MARK = re.compile(r"\([٠-٩]+\)|«[٠-٩]+»")


def _ends_as(before: str, verse: str) -> bool:
    """The letters before a verse number end as the verse ends (the typing's spelling aside)."""
    have = _letters(_NOTE_MARK.sub(" ", before))
    want = verse[-14:]
    if len(have) < len(want):
        return False
    sm = difflib.SequenceMatcher(None, have[-len(want) - 3 :], want, autojunk=False)
    return sum(b.size for b in sm.get_matching_blocks()) >= 0.8 * len(want)


def _slipped_headings(
    text: str, heads: list[tuple[int, int, int, int, int]], verse_letters: dict[tuple[int, int], str]
) -> list[str]:
    """A heading that names another sūra than the run it stands in, where the run lacks exactly its verses and its own
    sūra has them under another heading, is the typing's slip (Darwaza: «[سورة الإسراء (١٧) : الآيات ٣ الى ٦]» between
    Yūnus 1–2 and 7–10, over Yūnus's commentary, with al-Isrāʾ 3–6 quoted in place of Yūnus 3–6). It is read as the
    run's; a quotation under it that is the other sūra's verses is left out, so no verse is shown as another. Changes
    ``heads`` in place; returns what was corrected, for the report."""
    out: list[str] = []
    for k in range(1, len(heads) - 1):
        p, (hs, he, s, a, b), n = heads[k - 1], heads[k], heads[k + 1]
        if not (p[2] == n[2] != s and p[4] + 1 == a and b + 1 == n[3]):
            continue
        if not any(x[2] == s and x[3] <= a and b <= x[4] for i, x in enumerate(heads) if i != k):
            continue
        run = p[2]
        note = f"{run}:{a}-{b} (headed {s}:{a}-{b})"
        last = text.find(f"({str(b).translate(_AR_DIGITS)})", he, he + 3000)
        if last >= 0:
            end = text.find("\n", last)
            end = len(text) if end < 0 else end
            quoted = _letters(_NOTE_MARK.sub(" ", text[he:end]))
            other = "".join(verse_letters.get((s, v), "") for v in range(a, b + 1))
            sm = difflib.SequenceMatcher(None, quoted, other, autojunk=False)
            if other and sum(x.size for x in sm.get_matching_blocks()) >= 0.9 * len(other):
                he = end
                note += f", its quotation of {s}:{a}-{b} left out"
        heads[k] = (hs, he, run, a, b)
        out.append(note)
    return out


def _unheaded_blocks(
    text: str,
    heads: list[tuple[int, int, int, int, int]],
    counts_by_surah: list[int],
    verse_letters: dict[tuple[int, int], str],
) -> list[tuple[int, int, int, int, int]]:
    """Verses the digital edition quotes without the heading the print sets over them (Darwaza's Ṣād 12–85, al-Najm
    19–62): in the passage over the verses just before them, each verse's number is taken where the letters before
    it end as the verse does, and a block (the verses quoted together, with no commentary between them) starts at
    the line its first verse opens; the block becomes a passage as a heading would make it."""
    covered: dict[int, set[int]] = {}
    for _, _, s, a, b in heads:
        covered.setdefault(s, set()).update(range(a, b + 1))
    starts = sorted(h[0] for h in heads)
    out: list[tuple[int, int, int, int, int]] = []
    for s, have in sorted(covered.items()):
        missing = [a for a in range(1, counts_by_surah[s - 1] + 1) if a not in have]
        runs: list[list[int]] = []
        for a in missing:
            if runs and runs[-1][1] == a - 1:
                runs[-1][1] = a
            else:
                runs.append([a, a])
        for g0, g1 in runs:
            before = [h for h in heads if h[2] == s and h[4] < g0]
            if not before:
                continue
            h = max(before, key=lambda x: (x[4], x[0]))
            lo, hi = h[1], next((x for x in starts if x > h[0]), len(text))
            pos: dict[int, tuple[int, int]] = {}  # verse → (where its number stands, where its block starts)
            at = lo
            for n in range(g0, g1 + 1):
                want = verse_letters.get((s, n), "")
                mark = f"({str(n).translate(_AR_DIGITS)})"
                i = text.find(mark, at, hi)
                while i >= 0:
                    if _ends_as(text[max(lo, i - 80) : i], want):
                        prev = pos.get(n - 1)
                        if prev and len(_letters(text[prev[0] : i])) <= 1.3 * len(want) + 20:
                            pos[n] = (i, prev[1])
                            break
                        ls = i
                        for _ in range(3):
                            ls = text.rfind("\n", lo, ls) + 1 if ls > lo else lo
                            got = len(_letters(_NOTE_MARK.sub(" ", text[ls:i])))
                            if got >= 0.6 * len(want):
                                break
                            ls -= 1
                        if 0.6 * len(want) <= got <= 1.25 * len(want) + 12:
                            pos[n] = (i, max(ls, lo))
                            break
                    i = text.find(mark, i + 1, hi)
                if n in pos:
                    at = pos[n][0] + len(mark)
            blocks: dict[int, list[int]] = {}
            for n, (_, start) in sorted(pos.items()):
                blocks.setdefault(start, []).append(n)
            for start, ns in blocks.items():
                if start > lo and ns == list(range(ns[0], ns[-1] + 1)):
                    out.append((start, start, s, ns[0], ns[-1]))
    return out


def _page_groups(notes: list[tuple[str, int]]) -> str | None:
    """A passage's notes, a page's together and the pages apart by an empty line: the print numbers its notes afresh
    on every page, so «(١)» may stand twice in one passage, once for each page."""
    groups: list[list[str]] = []
    last = None
    for note, page in notes:
        if page != last:
            groups.append([])
            last = page
        groups[-1].append(note)
    return "\n\n".join("\n".join(g) for g in groups) or None


def quranpedia(
    path: Path,
    counts_by_surah: list[int],
    names: dict[str, int],
    print_notes: str,
    verse_letters: dict[tuple[int, int], str],
) -> tuple[list[Row], dict[str, Any]]:
    """Each run of verses under the edition's own heading over it, to the next heading; a sūra's introduction (from
    its title to its first heading) opens its first passage. What stands before the first sūra (the author's
    introductions), a volume's indexes and its closing line belong to no verse and are left out. ``verse_letters``:
    each verse's letters (tafsir_shamela._letters), to find the verses the digital edition left without a heading."""
    data = json.loads(gzip.decompress(path.read_bytes()))
    counts: Counter[str] = Counter()
    parts: list[str] = []
    length = 0
    notes_at: list[tuple[int, str, int]] = []  # (offset in the text, one note, its page)
    page_no = 0
    index_run = False
    for page in _pages(data, counts):
        body_html, notes = _split_notes(page, print_notes, counts)
        body = html_text(body_html)
        if not body and not notes:
            continue
        first = body.split("\n", 1)[0].replace(" ", "")
        # a volume's indexes run from a page headed «فهرس…» to the page that opens a sūra or heads its verses
        if first.startswith("فهرس") or (index_run and not (_HEAD.search(body) or _TITLE.search(body[:200]))):
            index_run = True
            counts["index_pages_dropped"] += 1
            continue
        index_run = False
        body, n_end = _VOLUME_END.subn("", body)
        counts["volume_ends_dropped"] += n_end
        body, n_others = _without_others(body)
        counts["notes_by_others_dropped"] += n_others
        body = body.strip()
        page_no += 1
        if not body:
            if notes.strip():
                notes_at.append((length, notes.strip(), page_no))
            continue
        if parts:
            block = re.match(r"\s*<(?:p|div|table)", body_html) is not None
            joint = "\n" if block or _ENDS.search(parts[-1][-40:]) or body.startswith(("[", "بِسْمِ")) else " "
            parts.append(joint)
            length += len(joint)
        at = length
        parts.append(body)
        length += len(body)
        if not notes.strip():
            continue
        counts["pages_with_notes"] += 1
        items = [(m.start(), m.group(1)) for m in _NOTE.finditer(notes)]
        if not items or items[0][0] != 0:
            items.insert(0, (0, ""))
        # a note's mark, looked for after the one before it and never inside a heading («[سورة البقرة (٢) : …]»)
        bare = _HEAD.sub(lambda m: " " * len(m.group(0)), body)
        pos = 0
        for k, (s0, n) in enumerate(items):
            note = notes[s0 : items[k + 1][0] if k + 1 < len(items) else len(notes)].strip()
            if not note:
                continue
            found = [i for i in (bare.find(f"({n})", pos), bare.find(f"«{n}»", pos)) if i >= 0] if n else []
            if found:
                pos = min(found)
            else:
                counts["notes_without_their_mark"] += 1
            notes_at.append((at + pos, note, page_no))
    text = "".join(parts)

    heads: list[tuple[int, int, int, int, int]] = []
    for m in _HEAD.finditer(text):
        s = int(m.group("s").translate(_DIGITS))
        nums = [int(x.translate(_DIGITS)) for x in re.findall(r"[٠-٩]+", m.group("spec"))]
        if not (1 <= s <= len(counts_by_surah)) or not nums:
            counts["headings_unread"] += 1
            continue
        a, b = nums[0], nums[-1]
        if not (1 <= a <= b <= counts_by_surah[s - 1]):
            counts["headings_out_of_range"] += 1
            continue
        heads.append((m.start(), m.end(), s, a, b))
    corrected = _slipped_headings(text, heads, verse_letters)
    recovered = _unheaded_blocks(text, heads, counts_by_surah, verse_letters)
    counts["verses_found_without_heading"] = sum(b - a + 1 for _, _, _, a, b in recovered)
    heads = sorted(heads + recovered)
    # each sūra's introduction: its title, between the heading before the sūra's first heading and that heading
    first_of: dict[int, int] = {}
    for k, h in enumerate(heads):
        first_of.setdefault(h[2], k)
    intro_at: dict[int, int] = {}
    for s, k in first_of.items():
        lo = heads[k - 1][1] if k else 0
        for m in _TITLE.finditer(text, lo, heads[k][0]):
            n = m.group("n")
            named = int(n.translate(_DIGITS)) if n else _surah_of("سورة " + m.group("name"), names)
            if named == s:
                b = _BASMALA.search(text, max(lo, m.start() - 60), m.start())
                intro_at[s] = b.start() if b else m.start()
                break
    # a passage runs from its heading to the next heading or the next introduction
    cuts = sorted({h[0] for h in heads} | set(intro_at.values()) | {len(text)})
    nxt = {c: cuts[i + 1] for i, c in enumerate(cuts[:-1])}

    def piece(a: int, b: int) -> str:
        return _BLOCK_NO.sub("", text[a:b].rstrip()).strip()

    rows: list[Row] = []
    for k, (hs, he, s, a, b) in enumerate(heads):
        end = nxt[hs]
        body, lo = piece(he, end), hs
        if first_of[s] == k and s in intro_at:
            lo = intro_at[s]
            body = piece(lo, hs) + "\n" + body
        notes = _page_groups([(n, pg) for at, n, pg in notes_at if lo <= at < end])
        rows.append((s, a, b, None, body, notes, None))
    counts["front_matter_chars"] = min([*intro_at.values(), *(h[0] for h in heads)], default=len(text))
    # one run under two headings (the print comes back to it) is one passage, its parts in the print's order
    merged: dict[tuple[int, int, int], list[Row]] = {}
    for r in rows:
        merged.setdefault((r[0], r[1], r[2]), []).append(r)
    out: list[Row] = []
    for (s, a, b), rs in merged.items():
        counts["headings_repeated"] += len(rs) - 1
        notes = "\n\n".join(r[5] for r in rs if r[5]) or None
        out.append((s, a, b, None, "\n".join(r[4] for r in rs), notes, None))
    out.sort(key=lambda r: (r[0], r[1], r[2]))
    overlaps = [
        f"{x[0]}:{x[1]}-{x[2]}|{y[1]}-{y[2]}" for x, y in pairwise(out) if x[0] == y[0] and y[1] <= x[2]
    ]
    every = {(s, a) for s, c in enumerate(counts_by_surah, start=1) for a in range(1, c + 1)}
    covered = {(s, a) for s, lo, hi, *_ in out for a in range(lo, hi + 1)}
    gone = sorted(every - covered)
    report = {
        "passages": len(out),
        "verses_covered": len(covered),
        "verses_missing": len(gone),
        "missing": [f"{s}:{a}" for s, a in gone][:60],
        "overlaps": overlaps[:20],
        "overlap_count": len(overlaps),
        "introductions_missing": sorted(set(first_of) - set(intro_at)),
        "headings_read_by_their_run": corrected,
        "notes": len(notes_at),
        **dict(counts),
        "book": data.get("book", {}).get("name"),
    }
    return out, report


def zilal(path: Path, counts_by_surah: list[int]) -> tuple[list[Row], dict[str, Any]]:
    data = json.loads(gzip.decompress(path.read_bytes()))
    rows: list[Row] = []
    gaps: list[str] = []
    for s in range(1, len(counts_by_surah) + 1):
        segs = data["surahs"][str(s)]
        intro = "\n".join(g["text"].strip() for g in segs if int(g["from"]) == 0)
        expected = 1
        first = True
        for g in segs:
            a, b = int(g["from"]), int(g["to"])
            if a == 0:
                continue
            if a != expected:
                gaps.append(f"{s}:{expected}-{a - 1}")
            text = g["text"].strip()
            if first and intro:
                text = intro + "\n" + text
            first = False
            rows.append((s, a, b, None, text, None, None))
            expected = b + 1
        if expected != counts_by_surah[s - 1] + 1:
            gaps.append(f"{s}:{expected}-{counts_by_surah[s - 1]}")
    return rows, {
        "passages": len(rows),
        "verses_covered": sum(b - a + 1 for _, a, b, *_ in rows),
        "gaps": gaps,
        "edition": data.get("book", {}).get("edition"),
    }


_BRACES = re.compile(r"\{([^{}]{2,})\}")


def openiti_citations(
    path: Path, verses: list[dict[str, Any]], surahs: list[dict[str, Any]]
) -> tuple[list[Row], dict[str, Any]]:
    """Each section of an OpenITI version under every verse it quotes in braces (resolved by the Quran's text)."""
    raw = path.read_text(encoding="utf-8")
    c = openiti_clean(raw, path.name)
    text = c.text
    qi = QuranIndex(verses, surahs)
    heads = sorted(c.headings)
    # (title, start, end): the text before the first heading, then each heading's section to the next heading
    sections = [(None, 0, heads[0][0] if heads else len(text))]
    for i, (hs, he) in enumerate(heads):
        sections.append(
            (text[hs:he].strip() or None, he, heads[i + 1][0] if i + 1 < len(heads) else len(text))
        )
    counts: Counter[str] = Counter()
    rows: list[Row] = []
    for title, start, end in sections:
        body = text[start:end].strip()
        if not body:
            continue
        spans = [(m.start(1), m.end(1)) for m in _BRACES.finditer(body)]
        counts["quotations"] += len(spans)
        cited: dict[tuple[int, int], list[list[int]]] = {}
        for cit in qi.find(body, frozenset(), spans):
            if cit.status != "resolved":
                counts[f"quotations_{cit.status}"] += 1
                continue
            counts["quotations_resolved"] += 1
            for k in cit.verse_keys:
                s, a = (int(x) for x in k.split(":"))
                cited.setdefault((s, a), []).append([max(cit.start - 1, 0), min(cit.end + 1, len(body))])
        counts["sections"] += 1
        counts["sections_citing"] += bool(cited)
        for (s, a), marks in sorted(cited.items()):
            rows.append((s, a, a, title, body, None, marks))
    report = dict(counts)
    report["verses_covered"] = len({(r[0], r[1]) for r in rows})
    report["characters"] = len(text)
    return rows, report

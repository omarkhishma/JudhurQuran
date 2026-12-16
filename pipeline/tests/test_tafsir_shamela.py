"""The tafsirs read from the Shamela 4 dataset are tied to the verses by their own text (D-TAF1).

The rules are checked on small books written for each case; the pinned books are then read whole: al-Wāḥidī's al-Wasīṭ
covers every verse once, in order, and loses no letter of the book; every passage of al-Saʿdī's al-Qawāʿid stands under
a verse it quotes, with the place it quotes it marked.
"""

from __future__ import annotations

import json
import re
from functools import cache
from pathlib import Path

from jadhr_pipeline.tafsir_shamela import _letters, cited_verses, read_book, verse_blocks

RAW = Path(__file__).resolve().parents[2] / "data" / "raw"
HAFS = RAW / "kfgqpc-uthmanic-hafs-v2-0" / "UthmanicHafs_v2-0 data" / "hafsData_v2-0.json"

# a sūra of four verses, its own name; the second sūra's verses are quoted from elsewhere
VERSES = {
    (1, 1): "قل هو الله أحد",
    (1, 2): "الله الصمد",
    (1, 3): "لم يلد ولم يولد",
    (1, 4): "ولم يكن له كفوا أحد",
    (2, 1): "والعصر",
    (2, 2): "إن الإنسان لفي خسر",
}
SURAHS = [
    {"number": 1, "name_ar": "الإخلاص", "verse_count": 4},
    {"number": 2, "name_ar": "العصر", "verse_count": 2},
]


def _pages(*bodies: str, footnotes: list[str | None] | None = None) -> list[dict]:
    notes = footnotes or [None] * len(bodies)
    return [
        {"sequence_num": i, "body": b, "footnotes": f}
        for i, (b, f) in enumerate(zip(bodies, notes, strict=True))
    ]


def _title(t: str, n: int = 1) -> str:
    return f'<span data-type="title" id=toc-{n}>{t}</span>'


def test_a_block_is_the_verses_quoted_whole_with_their_numbers_and_runs_to_the_next() -> None:
    book = _pages(
        _title("سورة الإخلاص")
        + "\rمكية.\r﴿قُلْ هُوَ اللَّهُ أَحَدٌ ﴿١﴾ اللَّهُ الصَّمَدُ ﴿٢﴾ ﴾ [الإخلاص: ١-٢] قال ابن عباس: …\r"
        # a phrase of a verse quoted in the commentary is not a block, nor another sūra's verse
        + "وقوله: ﴿لَمْ يَلِدْ﴾ [الإخلاص: ٣] أي … كقوله: ﴿وَالْعَصْرِ ﴿١﴾ ﴾ [العصر: ١]\r"
        # the typing reverses the brackets: the verse numbers still make the block
        + "﴾ لَمْ يَلِدْ وَلَمْ يُولَدْ ﴿٣﴾ وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ ﴿٤﴾ ﴿ [الإخلاص: ٣-٤] تفسيرهما.",
        # one verse quoted whole without its number, where his lemmas stand: at its line's start, after «فقال:»
        _title("سورة العصر", 2)
        + "\r﴿وَالْعَصْرِ﴾ [العصر: ١] أقسم.\rثم ذكر جوابه فقال: ﴿إِنَّ الْإِنْسَانَ لَفِي خُسْرٍ﴾ [العصر: ٢]",
    )
    out, report = verse_blocks(book, VERSES, SURAHS)
    assert [(s, a, b) for s, a, b, _ in out] == [(1, 1, 2), (1, 3, 4), (2, 1, 1), (2, 2, 2)]
    # a sūra's first passage opens at its heading; the markup is lifted, the words kept
    assert out[0][3].startswith("سورة الإخلاص\nمكية.") and "كقوله" in out[0][3]
    assert out[1][3].startswith("﴾ لَمْ يَلِدْ")
    assert "gaps" not in report and report["verses_covered"] == 6


def test_a_verse_quoted_whole_inside_a_report_is_not_a_block() -> None:
    book = _pages(
        _title("سورة الإخلاص")
        + "\rقال رسول الله ﷺ: ثم يقول: ﴿قُلْ هُوَ اللَّهُ أَحَدٌ﴾ [الإخلاص: ١] فضلها.\r"
        + "﴿قُلْ هُوَ اللَّهُ أَحَدٌ﴾ [الإخلاص: ١] التفسير.\r"
        + "﴿اللَّهُ الصَّمَدُ ﴿٢﴾ لَمْ يَلِدْ وَلَمْ يُولَدْ ﴿٣﴾ وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ ﴿٤﴾ ﴾ [الإخلاص: ٢-٤]"
    )
    out, _ = verse_blocks(book, VERSES, SURAHS[:1])
    assert [(a, b) for _, a, b, _ in out] == [(1, 1), (2, 4)]
    assert "فضلها" in out[0][3]  # the report stays in the sūra's first passage, before the author's own lemma


def test_verses_the_author_explains_phrase_by_phrase_join_the_passage_that_names_them() -> None:
    book = _pages(
        _title("سورة الإخلاص")
        + "\r﴿قُلْ هُوَ اللَّهُ أَحَدٌ ﴿١﴾ اللَّهُ الصَّمَدُ ﴿٢﴾ ﴾ [الإخلاص: ١-٢] شرحهما، "
        + "﴿لَمْ يَلِدْ﴾ [الإخلاص: ٣] أي …\r"
        + "﴿وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ﴾ [الإخلاص: ٤] آخرها."
    )
    out, report = verse_blocks(book, VERSES, SURAHS[:1])
    assert [(a, b) for _, a, b, _ in out] == [(1, 3), (4, 4)]
    assert report["skipped"] == {"gap_named_in_the_passage_before": 1} and "gaps" not in report


def test_a_rule_stands_under_every_verse_it_quotes_and_marks_where() -> None:
    book = _pages(
        _title("مقدمة") + "\rكتاب قواعد.",
        _title("القاعدة الأولى", 2)
        # spelling aside (السماوات), a shortened quotation, a reference written «من … :»
        + "\rقال تعالى: ﴿قُلْ هُوَ اللَّهُ أَحَدٌ﴾ [الإخلاص: ١] وقوله: ﴿لَمْ يَلِدْ ـ الآية﴾ [الإخلاص: ٣] (١)\r"
        + "وقال: ﴿وَالْعَصْرِ * إِنَّ الْإِنْسَانَ لَفِي خُسْرٍ﴾ [العصر من ١: ٢]",
        _title("القاعدة الثانية", 3)
        # the edition's number slipped: the quotation decides, where it stands in one verse of the sūra only
        + "\r﴿اللَّهُ الصَّمَدُ﴾ [الإخلاص: ٤]، وعن غير الآية [الإخلاص: ٩]",
        footnotes=[None, "(١) حاشية المحقق.", None],
    )
    out, report = cited_verses(book, VERSES, SURAHS)
    assert [h for h, _, _ in out] == ["مقدمة", "القاعدة الأولى", "القاعدة الثانية"]
    first = out[1]
    assert sorted(first[1]) == [(1, 1), (1, 3), (2, 1), (2, 2)]
    for spans in first[1].values():
        for a, b in spans:
            assert first[2][a] == "﴿" and first[2][b - 1] == "]"
    assert "(١)" not in first[2] and report["footnote_markers_removed"] == 1
    assert sorted(out[2][1]) == [(1, 2)]
    assert report["references_corrected_by_their_quotation"] == ["[الإخلاص: ٤] → 1:2"]
    assert report["no_such_verse"] == 1


@cache
def _quran() -> tuple[dict[tuple[int, int], str], list[dict]]:
    rows = json.loads(HAFS.read_text(encoding="utf-8"))
    verses = {(int(r["sura_no"]), int(r["aya_no"])): r["aya_text_emlaey"] for r in rows}
    surahs: dict[int, dict] = {}
    for r in rows:
        s = surahs.setdefault(
            int(r["sura_no"]), {"number": int(r["sura_no"]), "name_ar": r["sura_name_ar"], "verse_count": 0}
        )
        s["verse_count"] += 1
    return verses, list(surahs.values())


def test_al_wasit_covers_every_verse_once_in_order_and_loses_no_letter() -> None:
    folder = RAW / "shamela4-tafsir" / "5891"
    verses, surahs = _quran()
    pages, _ = read_book(folder)
    out, report = verse_blocks(pages, verses, surahs)
    assert "gaps" not in report and report["verses_covered"] == 6236 and report["sections"] == 114
    seen = [(s, a) for s, first, last, _ in out for a in range(first, last + 1)]
    assert seen == sorted(verses)  # each verse once, in the mushaf's order
    # the passages together are the book from al-Fātiḥa's heading to its end, letter for letter
    text = "\n".join((p.get("body") or "") for p in pages)
    start = text.index('<span data-type="title" id=toc-1>')
    assert _letters("".join(t for *_, t in out)) == _letters(re.sub(r"<[^>]+>", "", text[start:]))


def test_al_qawaid_stands_only_under_verses_it_quotes_with_each_citation_marked() -> None:
    folder = RAW / "shamela4-tafsir" / "3237"
    verses, surahs = _quran()
    pages, _ = read_book(folder)
    out, report = cited_verses(pages, verses, surahs)
    assert report["sections"] == 72 and report["references"] == 432
    # one reference names a sūra the quotation is not from (al-Layl's verses as «الشمس من ١٨:١٥»): left out
    assert (
        report["no_such_verse"] == 1 and "unresolved" not in report and "quotation_not_in_verse" not in report
    )
    assert report["verses_covered"] == 386
    for _, cited, text in out:
        assert all(ord(c) <= 0xFFFF for c in text)  # offsets read the same in the browser (UTF-16)
        for spans in cited.values():
            for a, b in spans:
                assert text[b - 1] == "]" and re.search(r"\[[^\]]+\]$", text[a:b])

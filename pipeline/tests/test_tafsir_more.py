"""The four tafsirs of the owner's decision of 2026-12-16 are tied to the verses by their sources' own structure.

The rules are checked on small dumps written for each case — a book in the mushaf's order whose dump files pages out
of place, a book in the order of revelation with indexes, a heading left off and a heading that names the wrong sūra —
and the pinned sources are then read whole.
"""

from __future__ import annotations

import gzip
import json
import re
import unicodedata
from functools import cache
from pathlib import Path

from jadhr_pipeline.ecosystem.commentary import surah_names
from jadhr_pipeline.tafsir_more import openiti_citations, quranpedia, zilal
from jadhr_pipeline.tafsir_shamela import _letters

RAW = Path(__file__).resolve().parents[2] / "data" / "raw"
HAFS = RAW / "kfgqpc-uthmanic-hafs-v2-0" / "UthmanicHafs_v2-0 data" / "hafsData_v2-0.json"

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
COUNTS = [4, 2]
LETTERS = {k: _letters(v) for k, v in VERSES.items()}
NAMES = surah_names(SURAHS)
BASMALA = '<p class="text-center">بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ</p>\n'


def _dump(tmp: Path, entries: list[tuple[int, int, list[dict]]]) -> Path:
    path = tmp / "dump.json.gz"
    data = {"book": {"name": "كتاب"}, "ayahs": [{"surah": s, "ayah": a, "content": c} for s, a, c in entries]}
    path.write_bytes(gzip.compress(json.dumps(data, ensure_ascii=False).encode("utf-8")))
    return path


def _page(text: str, page: int | None, part: int = 1) -> dict:
    return (
        {"text": text, "part": str(part), "page": page, "ayahs": ""} if page is not None else {"text": text}
    )


def test_a_book_in_the_mushafs_order_is_cut_at_its_headings_with_each_suras_introduction() -> None:
    p5 = _page(
        '<p class="text-center">[سُورَة الْإِخْلَاص (١) : الْآيَات ١ إِلَى ٢]</p>\nقل هو الله أحد (١) الله الصمد (٢)<br />\n'
        "شرح الآيتين يمتد إلى",
        5,
    )
    p6 = _page(
        'الصفحة التالية.<br />\n[٣]<p class="text-center">\n[سُورَة الْإِخْلَاص (١) : آيَة ٣]</p>\nلم يلد ولم يولد (٣)<br />\n'
        "شرح الثالثة (١) هنا.<br />\n_________<br />\n(١) حاشية المؤلف.",
        6,
    )
    p7 = _page(
        '<p class="text-center">[سُورَة الْإِخْلَاص (١) : آيَة ٤]</p>\nولم يكن له كفوا أحد (٤)<br />\nشرح الرابعة.',
        7,
    )
    p8 = _page(
        BASMALA
        + '<span class="text-danger">٢-</span> سُورَةُ الْعَصْرِ<br />\nمقدمة سورة العصر.<br />\n[١]<p class="text-center">\n'
        "[سُورَة الْعَصْر (٢) : آيَة ١]</p>\nوالعصر (١)<br />\nشرح القسم.",
        8,
    )
    added = _page("مقال أضافه معد النسخة الرقمية (*)", None)
    # the first volume's front pages, filed under a later verse: the author's introduction, then al-Ikhlāṣ's
    p2 = _page("مقدمة المؤلف للكتاب.", 2)
    p3 = _page(BASMALA + '<span class="text-danger">١-</span> سُورَةُ الْإِخْلَاصِ<br />\nمقدمة سورة الإخلاص.', 3)
    p9 = _page(
        '<p class="text-center">[سُورَة الْعَصْر (٢) : آيَة ٢]</p>\nإن الإنسان لفي خسر (٢)<br />\nشرح الثانية.', 9
    )
    path = _dump(
        Path(__import__("tempfile").mkdtemp()),
        [
            (1, 1, [p5, p6]),
            (1, 2, [p5, p6]),
            (1, 3, [p6, p7]),
            (1, 4, [p7]),
            (2, 1, [p8, added, p2, p3]),
            (2, 2, [p9]),
        ],
    )
    rows, report = quranpedia(path, COUNTS, NAMES, "rule", LETTERS)
    by = {(s, a, b): (text, notes) for s, a, b, _, text, notes, _ in rows}
    assert sorted(by) == [(1, 1, 2), (1, 3, 3), (1, 4, 4), (2, 1, 1), (2, 2, 2)]
    first = by[(1, 1, 2)][0]
    # the sūra's introduction opens its first passage; the author's introduction before it belongs to no verse
    assert first.startswith("بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ\n١- سُورَةُ الْإِخْلَاصِ\nمقدمة سورة الإخلاص.\nقل هو الله أحد")
    # a page that ends inside a sentence runs on after a space; the print's «[٣]» before the next heading goes
    assert first.endswith("شرح الآيتين يمتد إلى الصفحة التالية.")
    assert by[(1, 3, 3)] == ("لم يلد ولم يولد (٣)\nشرح الثالثة (١) هنا.", "(١) حاشية المؤلف.")
    assert (
        by[(2, 1, 1)][0] == "بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ\n٢- سُورَةُ الْعَصْرِ\nمقدمة سورة العصر.\nوالعصر (١)\nشرح القسم."
    )
    assert not any("[سُورَة" in t or "مقدمة المؤلف" in t or "(*)" in t for t, _ in by.values())
    assert report["unprinted_pages_dropped"] == 1 and report["pages_put_back_in_front"] == 2
    assert report["verses_covered"] == 6 and report["introductions_missing"] == []


def test_a_book_in_the_order_of_revelation_is_read_by_volume_and_page_without_its_indexes() -> None:
    pages = {
        (1, 5): "مقدمة الكتاب العامة.",
        (1, 6): "سورة العصر<br />\nمقدمة سورة العصر.<br />\n"
        '<p class="text-center">[سورة العصر (٢) : الآيات ١ الى ٢]</p>\nوالعصر (١) إن الإنسان لفي خسر (٢)<br />\n'
        'شرح «١» السورة.<br />\n<div class="foot-notes">\n(١) انظر الطبري.</div>',
        (1, 7): '<p class="text-center">\n[تم بتوفيق الله الجزء الأول ويليه الجزء الثاني]</p>',
        (1, 8): "فهرس محتويات الجزء الأول<br />\nتفسير سورة العصر ٦",
        (1, 9): "سورة العصر ٦<br />\nسورة الإخلاص ٨",
        # al-Ikhlāṣ: its last two verses quoted and explained without the heading the print sets over them
        (2, 5): "سورة الإخلاص<br />\nمقدمة سورة الإخلاص.<br />\n"
        '<p class="text-center">[سورة الإخلاص (١) : الآيات ١ الى ٢]</p>\nقل هو الله أحد (١) الله الصمد (٢)<br />\n'
        "شرح الآيتين.<br />\nلم يلد ولم يولد (٣) ولم يكن له كفوا أحد (٤)<br />\nشرح الأخيرتين.",
        (2, 6): "«ورثة المرحوم المؤلف يشكرون الناشر»",
    }
    entries = [(2, 1, [_page(t, p, v) for (v, p), t in sorted(pages.items())])]
    path = _dump(Path(__import__("tempfile").mkdtemp()), entries)
    rows, report = quranpedia(path, COUNTS, NAMES, "div", LETTERS)
    by = {(s, a, b): (text, notes) for s, a, b, _, text, notes, _ in rows}
    assert sorted(by) == [(1, 1, 2), (1, 3, 4), (2, 1, 2)]
    assert by[(2, 1, 2)] == (
        "سورة العصر\nمقدمة سورة العصر.\nوالعصر (١) إن الإنسان لفي خسر (٢)\nشرح «١» السورة.",
        "(١) انظر الطبري.",
    )
    assert (
        by[(1, 1, 2)][0]
        == "سورة الإخلاص\nمقدمة سورة الإخلاص.\nقل هو الله أحد (١) الله الصمد (٢)\nشرح الآيتين."
    )
    assert by[(1, 3, 4)][0] == "لم يلد ولم يولد (٣) ولم يكن له كفوا أحد (٤)\nشرح الأخيرتين."
    every = "\n".join(t for t, _ in by.values())
    assert "فهرس" not in every and "تم بتوفيق" not in every and "ورثة" not in every and "العامة" not in every
    assert report["read_by_volume_and_page"] == 1 and report["index_pages_dropped"] == 2
    assert report["verses_found_without_heading"] == 2 and report["verses_covered"] == 6


def test_a_heading_that_names_another_sura_inside_a_run_is_read_as_the_runs() -> None:
    page = (
        '<p class="text-center">[سورة الإخلاص (١) : آية ١]</p>\nقل هو الله أحد (١)<br />\nشرح الأولى.<br />\n'
        '<p class="text-center">[سورة العصر (٢) : آية ٢]</p>\nإن الإنسان لفي خسر (٢)<br />\nشرح الثانية من الإخلاص.<br />\n'
        '<p class="text-center">[سورة الإخلاص (١) : الآيات ٣ الى ٤]</p>\nلم يلد ولم يولد (٣) ولم يكن له كفوا أحد (٤)<br />\n'
        "شرح الأخيرتين.<br />\n"
        '<p class="text-center">[سورة العصر (٢) : الآيات ١ الى ٢]</p>\nوالعصر (١) إن الإنسان لفي خسر (٢)<br />\nشرح العصر.'
    )
    path = _dump(Path(__import__("tempfile").mkdtemp()), [(1, 1, [_page(page, 5)])])
    rows, report = quranpedia(path, COUNTS, NAMES, "div", LETTERS)
    by = {(s, a, b): text for s, a, b, _, text, _, _ in rows}
    # the quotation of al-ʿAṣr under it is not shown as al-Ikhlāṣ 2
    assert by[(1, 2, 2)] == "شرح الثانية من الإخلاص."
    assert report["headings_read_by_their_run"] == ["1:2-2 (headed 2:2-2), its quotation of 2:2-2 left out"]
    assert report["verses_covered"] == 6 and report["overlaps"] == []


def test_zilal_opens_each_sura_with_its_introduction_and_names_a_gap() -> None:
    tmp = Path(__import__("tempfile").mkdtemp()) / "z.json.gz"
    data = {
        "book": {"edition": "ط"},
        "surahs": {
            "1": [
                {"from": 0, "to": 0, "text": "مقدمة"},
                {"from": 1, "to": 2, "text": "درس"},
                {"from": 3, "to": 4, "text": "درس٢"},
            ],
            "2": [{"from": 1, "to": 1, "text": "د"}],
        },
    }
    tmp.write_bytes(gzip.compress(json.dumps(data, ensure_ascii=False).encode("utf-8")))
    rows, report = zilal(tmp, COUNTS)
    assert [(s, a, b, t) for s, a, b, _, t, _, _ in rows] == [
        (1, 1, 2, "مقدمة\nدرس"),
        (1, 3, 4, "درس٢"),
        (2, 1, 1, "د"),
    ]
    assert report["gaps"] == ["2:2-2"]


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
    return verses, sorted(surahs.values(), key=lambda s: s["number"])


def _pinned(book: int, notes: str) -> tuple[list, dict]:
    verses, surahs = _quran()
    counts = [s["verse_count"] for s in surahs]
    letters = {k: _letters(v) for k, v in verses.items()}
    return quranpedia(
        RAW / "quranpedia-tafsir" / f"tafsir-book-{book}.json.gz", counts, surah_names(surahs), notes, letters
    )


def _clean(rows: list) -> None:
    for s, a, b, _, text, _, _ in rows:
        assert text.strip(), f"{s}:{a}-{b} is empty"
        assert not re.search(r"\[\s*سُ?ورَ?ةُ?\s+[^\]\n]{1,40}\(\s*[٠-٩]+\s*\)\s*:", text), (
            f"{s}:{a} keeps a heading"
        )
        assert not re.search(r"(?m)^\s*فهرس|حقوق الطبع|ورثة المرحوم", re.sub(r"[ً-ْ]", "", text))


def test_ibn_ashur_on_the_pinned_dump() -> None:
    rows, report = _pinned(184, "rule")
    assert report["passages"] == 3844 and report["verses_covered"] == 6235 and report["missing"] == ["58:16"]
    assert report["introductions_missing"] == [] and report["overlaps"] == []
    assert report["pages_put_back_in_front"] == 132 and report["unprinted_pages_dropped"] == 35
    _clean(rows)
    starts = {(s, a): unicodedata.normalize("NFC", t) for s, a, _, _, t, _, _ in rows}
    nfc = lambda x: unicodedata.normalize("NFC", x)  # noqa: E731 — typed marks are compared after NFC
    assert starts[(1, 1)].startswith(nfc("بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ\n١- سُورَةُ الْفَاتِحَةِ"))
    assert starts[(2, 1)].startswith(nfc("بِسْمِ اللَّهِ الرَّحْمنِ الرَّحِيمِ\n٢- سُورَةُ الْبَقَرَةِ"))
    assert starts[(114, 1)].rstrip().endswith(nfc("وَكتبه: مُحَمَّدٌ الطَّاهِرُ ابْن عاشور."))


def test_darwaza_on_the_pinned_dump() -> None:
    rows, report = _pinned(330, "div")
    assert (
        report["passages"] == 1335
        and report["verses_covered"] == 6234
        and report["missing"] == ["6:63", "72:28"]
    )
    assert report["introductions_missing"] == [] and report["overlaps"] == []
    assert report["headings_read_by_their_run"] == [
        "10:3-6 (headed 17:3-6), its quotation of 17:3-6 left out"
    ]
    assert report["verses_found_without_heading"] == 119
    _clean(rows)
    starts = {(s, a): t for s, a, _, _, t, _, _ in rows}
    assert starts[(96, 1)].startswith("سورة العلق\n") and starts[(1, 1)].startswith(
        "(بسم الله الرّحمن الرّحيم)\nسورة الفاتحة"
    )
    assert starts[(10, 3)].startswith(". (١) اختلاف الليل والنهار")


def test_zilal_on_the_pinned_text_covers_every_verse_once() -> None:
    verses, surahs = _quran()
    rows, report = zilal(RAW / "zilal-github" / "zilal.json.gz", [s["verse_count"] for s in surahs])
    assert report["gaps"] == [] and report["passages"] == 314
    assert [(s, a) for s, lo, hi, *_ in rows for a in range(lo, hi + 1)] == sorted(verses)


def test_daqaiq_stands_under_the_verses_it_quotes_with_each_quotation_marked() -> None:
    verses, surahs = _quran()
    records = [{"surah": s, "ayah": a, "key": f"{s}:{a}", "text_imlaei": t} for (s, a), t in verses.items()]
    path = RAW / "openiti-tafsir" / "0728IbnTaymiyya.DaqaiqTafsir.Shamela0005487-ara1"
    rows, report = openiti_citations(path, records, surahs)
    assert report["quotations_resolved"] == 894 and report["verses_covered"] == 718
    for s, a, _, _, text, _, marks in rows:
        assert marks, f"{s}:{a}"
        for x, y in marks:
            assert text[x] == "{" and text[y - 1] == "}"
            assert all(ord(c) <= 0xFFFF for c in text)  # offsets read the same in the browser (UTF-16)


def test_a_passages_notes_keep_each_page_together_and_the_pages_apart() -> None:
    from jadhr_pipeline.tafsir_more import _page_groups

    # the print numbers its notes afresh on every page: two «(١)» in one passage are told apart by their pages
    notes = [("(١) أ", 4), ("(٢) ب", 4), ("(١) ج", 5)]
    assert _page_groups(notes) == "(١) أ\n(٢) ب\n\n(١) ج"
    assert _page_groups([]) is None

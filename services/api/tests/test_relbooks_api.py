"""The books of wujūh, furūq, aḍdād and fields read as books (P11.1f): the six books, a book's index, a section whole,
and a root's sections in them — its own section and the sections that name a word of it."""

from __future__ import annotations

from urllib.parse import quote

from fastapi.testclient import TestClient
from jadhr_api.main import app

client = TestClient(app)
BASE = "/api/v1/dictionary"


def _get(path: str) -> dict:
    r = client.get(BASE + path)
    assert r.status_code == 200, r.text
    return r.json()


def test_the_books_in_the_order_their_authors_died() -> None:
    books = _get("/books")["data"]
    assert [b["id"] for b in books] == [
        "anbari-addad",
        "askari-furuq",
        "fiqh-lugha",
        "mukhassas",
        "damghani",
        "nuzha",
    ]
    by = {b["id"]: b for b in books}
    assert by["askari-furuq"]["sections"] == 939 and by["askari-furuq"]["kind"] == "furuq"
    assert all(b["attribution_ar"] and b["licence"] for b in books)


def test_a_book_and_one_section_whole() -> None:
    b = _get("/books/askari-furuq")
    seqs = [s["seq"] for s in b["sections"]]
    assert len(seqs) == 939 and seqs == sorted(seqs) and all("body_ar" not in s for s in b["sections"])
    s = _get("/books/askari-furuq/93")
    assert s["heading_ar"] == "الفرق بين القراءة والتلاوة" and s["root_key"] == "قرأ"
    assert s["body_ar"].startswith("أن التلاوة لا تكون إلا لكلمتين فصاعدا")
    assert s["prev"]["seq"] == 92 and s["next"]["seq"] == 94 and s["book"]["id"] == "askari-furuq"
    assert (s["page_vol"], s["page"]) == (1, 63)
    # a wujūh section with the verses its senses cite
    t = _get("/books/damghani/69")
    assert t["body_ar"].startswith("الإنزال. الإتباع. الكتابة. القراءة") and "28:3" in t["verses"]
    # al-Mukhaṣṣaṣ is read as a book, but its sections link no root before the board reviews it
    m = _get("/books/mukhassas")
    assert all(x["root_key"] is None for x in m["sections"])
    assert client.get(f"{BASE}/books/nothing").status_code == 404
    assert client.get(f"{BASE}/books/askari-furuq/99999").status_code == 404


def test_a_roots_sections_its_own_first_then_those_that_name_it() -> None:
    r = _get(f"/book-sections/{quote('قرأ')}")
    assert r["root"] == "قرأ"
    books = [g["book"]["id"] for g in r["data"]]
    # by their authors' death; al-Mukhaṣṣaṣ, not opened to readers before review, links no root
    assert books == ["anbari-addad", "askari-furuq", "damghani", "nuzha"]
    askari = next(g for g in r["data"] if g["book"]["id"] == "askari-furuq")
    assert [s["heading_ar"] for s in askari["sections"]] == [
        "الفرق بين القرآن والفرقان",
        "الفرق بين القراءة والتلاوة",
    ]
    assert all(s["why"] == "own" and s["body_ar"] for s in askari["sections"])
    nuzha = next(g for g in r["data"] if g["book"]["id"] == "nuzha")
    huda = next(s for s in nuzha["sections"] if "الهدى" in s["heading_ar"])
    assert huda["why"] == "names" and huda["named"] and huda["body_ar"]
    # the passage that names the root's word, inside the section: what the reader sees first
    assert huda["hit"] and huda["hit"].split("\n")[0] in huda["body_ar"] and "القرآن" in huda["hit"]
    # a sense named by another word gives the sense's own text, not the word alone (al-Dāmaghānī «ت ل ا»)
    tala = next(
        s for s in next(g for g in r["data"] if g["book"]["id"] == "damghani")["sections"] if s["seq"] == 69
    )
    assert tala["hit"].startswith("الرابع: التلاوة القراءة")
    for g in r["data"]:
        order = [(s["why"] != "own", s["seq"]) for s in g["sections"]]
        assert order == sorted(order) and g["total"] >= len(g["sections"])
    assert client.get(f"{BASE}/book-sections/{quote('xyz')}").status_code == 404

"""The method's two new tafsirs through the API (D-TAF1): al-Wāḥidī's al-Wasīṭ over every verse, al-Saʿdī's rules only
under the verses they quote — every rule that quotes it, under its own title, the place it quotes it marked; each work
named as readers call it and credited with its edition. Against the loaded dataset."""

from __future__ import annotations

import re

from fastapi.testclient import TestClient
from jadhr_api.main import app

client = TestClient(app)


def get(path: str, **params: object) -> dict:
    r = client.get(path, params=params)
    assert r.status_code == 200, (path, r.status_code, r.text[:300])
    return r.json()


def commentary(key: str, *works: str) -> dict[str, dict]:
    return {
        c["work"]["id"]: c for c in get(f"/api/v1/verses/{key}/commentary", works=",".join(works))["data"]
    }


def test_every_tafsir_has_the_name_readers_call_it_by_and_the_new_two_their_edition() -> None:
    works = {w["id"]: w for w in get("/api/v1/works", kind="tafsir")["data"]}
    assert {"wahidi-wasit", "saadi-qawaid"} <= set(works)
    assert all(w["short_ar"] and w["short_en"] for w in works.values())
    for wid in ("wahidi-wasit", "saadi-qawaid"):
        assert (
            works[wid]["edition_ar"]
            and works[wid]["edition_en"]
            and works[wid]["source_id"] == "shamela4-tafsir"
        )
    assert works["wahidi-wasit"]["keyed_by"] == "passage" and works["wahidi-wasit"]["verse_coverage"] == 6236
    assert works["saadi-qawaid"]["keyed_by"] == "citation" and works["saadi-qawaid"]["scope_ar"]
    assert works["saadi-qawaid"]["verse_coverage"] == 386 and works["saadi-qawaid"]["passage_count"] == 450
    assert all(w["keyed_by"] == "passage" for i, w in works.items() if i != "saadi-qawaid")


def test_al_wasit_gives_the_block_a_verse_stands_in() -> None:
    c = commentary("2:255", "wahidi-wasit")["wahidi-wasit"]
    assert len(c["passages"]) == 1 and c["passage"] == c["passages"][0]
    p = c["passage"]
    assert p["heading"] is None and p["marks"] is None
    assert "الْحَيُّ الْقَيُّومُ" in p["text"]  # his lemma quotes the verse whole, vocalised as the edition prints it


def test_a_rule_stands_under_each_verse_it_quotes_and_marks_where() -> None:
    c = commentary("2:228", "saadi-qawaid")["saadi-qawaid"]
    rules = c["passages"]
    assert len(rules) == 3 and c["passage"] == rules[0]
    assert all(r["heading"].startswith("القاعدة") for r in rules) and len({r["heading"] for r in rules}) == 3
    for r in rules:
        assert r["verse_from"] == r["verse_to"] == "2:228" and r["marks"]
        for a, b in r["marks"]:
            cited = r["text"][a:b]
            assert cited.startswith("﴿") and re.search(r"\[البقرة:\s*[٠-٩]*٢٢٨[٠-٩،\s-]*\]$", cited), cited
    # a verse the book does not quote has nothing of it, said by an empty list
    none = commentary("1:1", "saadi-qawaid")["saadi-qawaid"]
    assert none["passages"] == [] and none["passage"] is None


def test_the_reference_the_edition_got_wrong_is_read_by_its_quotation() -> None:
    # «﴿وَإِنَّ اللَّهَ لَهُوَ الْعَزِيزُ الْحَكِيمُ﴾ [آل عمران: ٦٨]» quotes 3:62: it stands under 3:62, not 3:68
    at62 = commentary("3:62", "saadi-qawaid")["saadi-qawaid"]["passages"]
    assert any("[آل عمران: ٦٨]" in r["text"][a:b] for r in at62 for a, b in r["marks"])
    at68 = commentary("3:68", "saadi-qawaid")["saadi-qawaid"]["passages"]
    assert not any("[آل عمران: ٦٨]" in r["text"][a:b] for r in at68 for a, b in r["marks"])


def test_al_wahidis_blocks_are_offered_as_the_commentators_groupings() -> None:
    body = get("/api/v1/words/2:7:1/context")  # 2:6–7 is one of his blocks
    sources = {s["source"] for g in body["groupings"] for s in g["sources"]}
    assert "wahidi-wasit" in sources and "saadi-qawaid" not in sources

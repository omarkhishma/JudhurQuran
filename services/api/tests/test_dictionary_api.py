"""The Arabic dictionary (P11.1): every root the lexica file an article under, the Quran's and the others; a root
with each lexicon's articles in the scholars' order and the Quran as one layer; what a reader types reaching its root."""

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


def test_the_letters_and_the_roots_beyond_the_quran() -> None:
    letters = _get("/letters")["data"]
    assert len(letters) == 28 and letters[0]["letter"] == "ء"
    total = sum(x["roots"] for x in letters)
    quranic = sum(x["quranic"] for x in letters)
    # every root is under a letter, and most are not the Quran's
    assert quranic == 1642 and total == _get("/roots?limit=1")["total"] and total - quranic > 10_000
    ain = _get(f"/roots?first={quote('ع')}&letters=3&limit=50")
    assert ain["total"] > 300
    keys = [r["key"] for r in ain["data"]]
    assert keys == sorted(keys) and all(r["letters"] == 3 and r["first"] == "ع" for r in ain["data"])
    nxt = _get(f"/roots?first={quote('ع')}&letters=3&limit=50&after={quote(ain['next'])}")
    assert nxt["data"][0]["key"] > keys[-1]
    outside = _get(f"/roots?first={quote('ع')}&quranic=false&limit=5")["data"]
    assert outside and all(r["quran_root"] is None for r in outside)


def test_a_root_with_every_lexicon_in_the_scholars_order() -> None:
    ilm = _get(f"/roots/{quote('علم')}")
    # in the order their authors died (P11.1e added Mujmal, al-Muḥkam, the Asās, al-Nihāya, Mukhtār, Tuḥfat al-arīb,
    # ʿUmdat al-ḥuffāẓ, al-Miṣbāḥ and the Baṣāʾir)
    assert [w["id"] for w in ilm["works"]] == [
        "ayn",
        "tahdhib",
        "sihah",
        "maqayis",
        "mujmal",
        "muhkam",
        "mufradat",
        "asas",
        "nihaya",
        "mukhtar",
        "lisan",
        "tuhfa",
        "umda",
        "misbah",
        "qamus",
        "basair",
        "taj",
        "lane",
    ]
    assert ilm["quran"]["key"] == "علم" and ilm["quran"]["occurrences"] > 800
    assert all(a["excerpt"] for w in ilm["works"] for a in w["articles"])
    # a root outside the Quran, five letters
    q = _get(f"/roots/{quote('قبعثر')}")
    assert q["quran"] is None and q["letters"] == 5 and len(q["works"]) >= 3
    # one article whole, though the Quran does not have its root
    art = q["works"][0]["articles"][0]
    whole = _get(f"/entries/{art['id']}")
    assert len(whole["body"]) == art["length"] and "قبعثر" in whole["dict_roots"]


def test_what_a_reader_types_reaches_its_root() -> None:
    for typed, key in (
        ("سما", "سمو"),
        ("رد", "ردد"),
        ("أخذ", "ءخذ"),
        ("ء خ ذ", "ءخذ"),
        ("ʿ-l-m", "علم"),
        ("عِلْم", "علم"),
    ):
        assert _get(f"/roots/{quote(typed)}")["key"] == key, typed
    assert client.get(f"{BASE}/roots/{quote('xyz')}").status_code == 404
    # a Quranic root the lexica file elsewhere says where (the one left since P11.1e gave زلزل its articles)
    z = _get(f"/roots/{quote('صرصر')}")
    assert z["articles"] == 0 and z["filed_under"]["key"] == "صرر" and z["quran"]["key"] == "صرصر"


def test_an_unsettled_heading_names_its_candidates() -> None:
    page = _get(f"/roots/{quote('سار')}")
    rules = {a["rule"] for w in page["works"] for a in w["articles"]}
    assert "ambiguous" in rules
    assert {c["key"] for c in page["candidates"]} >= {"سير", "سور"}


def test_a_quranic_root_carries_the_gharib_works_glosses_on_its_words() -> None:
    """P11.1e: each Quran gharīb work's glosses on the root's words, verbatim, in the mushaf's order, each at a word
    that carries the root; a root outside the Quran has none."""
    ilm = _get(f"/roots/{quote('علم')}")
    works = ilm["gharib"]
    assert [w["id"] for w in works] == ["ibn-qutaybah-gharib", "sijistani-gharib", "ibn-haim-tibyan"]
    for w in works:
        assert w["attribution_ar"] and w["license"] and w["total"] == len(w["glosses"])
        order = [(g["surah"], g["ayah"], g["id"]) for g in w["glosses"]]
        assert order == sorted(order)
        for g in w["glosses"]:
            assert g["gloss"] and g["surah_ar"] and g["word_locations"]
            roots = {
                (client.get(f"/api/v1/words/{loc}").json().get("root") or {}).get("key")
                for loc in g["word_locations"][:3]
            }
            assert "علم" in roots or len(g["word_locations"]) > 3, (w["id"], g["id"])
    assert _get(f"/roots/{quote('قبعثر')}")["gharib"] == []

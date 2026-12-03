"""The learning surfaces carry each word's meaning (research 28 Q07): a set's words, the path's lessons, a root's
review and the word of the day — the Tafsir Center's meaning at the word's first place, as it stands."""

from __future__ import annotations

from fastapi.testclient import TestClient
from jadhr_api.db import connect, one
from jadhr_api.main import app

client = TestClient(app)


def _meaning(location: str) -> str:
    with connect() as conn:
        r = one(
            conn,
            """select wl.text from content.words w join content.tokens t on t.verse_id = w.verse_id and t.position = w.token_from
                 join content.word_layers wl on wl.token_id = t.id and wl.kind = 'meaning'
                where w.location = :l order by wl.part limit 1""",
            {"l": location},
        )
    assert r is not None
    return str(r["text"])


def test_a_sets_words_carry_their_meaning_at_their_first_place() -> None:
    d = client.get("/api/v1/collections/ilm").json()
    assert all(x["meaning_ar"] for x in d["items"])
    x = d["items"][0]
    assert x["meaning_ar"] == _meaning(x["first"]["location"])


def test_a_roots_review_reveals_each_word_with_its_meaning() -> None:
    d = client.post("/api/v1/review/root", json={"root": "اله", "pick": 0}).json()
    assert all(m["meaning_ar"] for m in d["family"])
    m = d["family"][0]
    assert m["meaning_ar"] == _meaning(m["meaning_at"])


def test_the_word_of_the_day_has_its_own_meaning() -> None:
    d = client.get("/api/v1/word-of-the-day").json()
    assert d["lemma"]["meaning_ar"]

"""Word by word (B2): every word of a sūra with its meaning at its place — the Tafsir Center's word layer, verbatim,
for every word (research 28 Q08) — its English gloss, its root's letters and its lemma's pattern; recounted here from
the tables."""

from __future__ import annotations

from fastapi.testclient import TestClient
from jadhr_api.db import connect, one
from jadhr_api.main import app

client = TestClient(app)


def test_every_word_of_a_sura_with_what_stands_under_it() -> None:
    d = client.get("/api/v1/surahs/2/interlinear").json()
    with connect() as conn:
        n = one(conn, "select count(*) as n from content.words where surah = 2")["n"]  # type: ignore[index]
        tc = one(
            conn,
            """select wl.text from content.words w join content.tokens t on t.verse_id = w.verse_id and t.position = w.token_from
                 join content.word_layers wl on wl.token_id = t.id and wl.kind = 'meaning'
                where w.location = '2:254:3' order by wl.part limit 1""",
        )
        w = one(
            conn,
            """select w.gloss_en, r.spaced, l.pattern from content.words w left join content.roots r on r.id = w.root_id
                 left join content.lemmas l on l.id = w.lemma_id where w.location = '2:255:1'""",
        )
    assert len(d["words"]) == n
    # every word has its meaning in Arabic, the Tafsir Center's as it stands
    assert all(v[0] for v in d["words"].values())
    assert d["words"]["2:254:3"][0] == tc["text"]  # type: ignore[index]
    assert d["words"]["2:255:1"][1:] == [w["gloss_en"], w["spaced"], w["pattern"]]  # type: ignore[index]
    assert d["meanings_from"]["publisher_ar"] == "مركز تفسير للدراسات القرآنية"
    assert client.get("/api/v1/surahs/115/interlinear").status_code == 404

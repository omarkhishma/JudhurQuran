"""A heading that is a word, not a root (Baṣāʾir dhawī al-tamyīz: «بصيرة فى الحزن», «… فى الرقبة والرقد والرقم»),
read to its Quranic roots by the Quran's own words — the Analyser's rules (``jadhr_arabic.analysis``), never a guess.

Each word of the heading is read («الرقبة والرقد…»: الرقبة, الرقد…; the و joining them and the article taken off):

1. ``letters`` — the word without its article is exactly a Quranic root of three or four letters (الحفظ → حفظ,
   نعج → نعج): ``high``;
2. ``form`` / ``clitic`` — the Quran writes the word so, or so after a clitic, with one root: ``high``; with two
   roots: ``low``, the others listed;
3. ``pattern`` / ``weak`` — the Quran's patterns, or the rules for weak and doubled radicals, read the word to a root
   the Quran has (الإنزال → نزل): ``medium``;
4. otherwise the word is unread and listed («بصيرة فى ذكر عاد» names a story, not a word).

The first word's reading files the article (a loose mapping: on the review list with its rule and confidence, shown
under the Quranic root only when ``high``, the site's rule for every loose mapping); the other words' readings of
``high`` link it to their roots on the dictionary's pages. A baṣīra on a letter («الدال») has no root.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from jadhr_arabic import strip_marks
from jadhr_arabic.analysis import analyse, vocabulary_from

from .rootmap import RootMatcher, skeleton_letters

_SKIP_FIRST = {"ذكر", "معنى", "ما"}  # «بصيرة فى ذكر …» names a person or a story, not a word
# a baṣīra on a letter itself («بصيرة فى الدال»): the letter, not a word
_LETTER_NAMES = {
    "الألف", "الهمزة", "الباء", "التاء", "الثاء", "الجيم", "الحاء", "الخاء", "الدال", "الذال", "الراء", "الزاى", "الزاي",
    "السين", "الشين", "الصاد", "الضاد", "الطاء", "الظاء", "العين", "الغين", "الفاء", "القاف", "الكاف", "اللام", "الميم",
    "النون", "الهاء", "الواو", "الياء",
}  # fmt: skip
_VOWEL_NOTES = {"بالفتح", "بالضم", "بالكسر", "والفتح", "والضم", "والكسر"}  # «الجهد بالفتح والضم»
_SPLIT = re.compile(r"[\s()/]+")


@dataclass(frozen=True)
class WordReading:
    root_key: str | None
    confidence: str | None
    rule: str
    alternatives: tuple[str, ...] = ()


class WordReader:
    def __init__(
        self,
        words: list[dict[str, Any]],
        roots: list[dict[str, Any]],
        patterns: list[dict[str, Any]],
        matcher: RootMatcher,
    ) -> None:
        rows = [
            {
                "lemma_id": w.get("lemma_id"),
                "root_id": w.get("root_id"),
                "pos": w.get("pos"),
                "norm": w.get("norm"),
                "norm_uthmani": w.get("norm_uthmani"),
                "norm_plain": w.get("norm_plain"),
            }
            for w in words
        ]
        self.vocab = vocabulary_from(rows, [{"id": r["id"], "key": r["key"]} for r in roots], patterns, [])
        self.matcher = matcher

    def word(self, word: str) -> WordReading:
        bare = skeleton_letters(word)
        if bare.startswith("ال") and len(bare) >= 4:
            bare = bare[2:]
        if 3 <= len(bare) <= 4:
            m = self.matcher.match(bare, {}, set())
            if m.match == "strict" and m.root_key:
                return WordReading(m.root_key, "high", "word-reading:letters")
        a = analyse(self.vocab, word)
        roots = list(dict.fromkeys(r.root for r in a.readings if r.root))
        if not roots:
            return WordReading(None, None, "unread")
        if a.kind in ("form", "clitic"):
            if len(roots) == 1:
                return WordReading(roots[0], "high", f"word-reading:{a.kind}")
            return WordReading(roots[0], "low", f"word-reading:{a.kind}-ambiguous", tuple(roots[1:]))
        return WordReading(roots[0], "medium", f"word-reading:{a.kind}", tuple(roots[1:]))

    def read(self, heading: str) -> list[WordReading]:
        """One reading per word of the heading, in order (empty when it names no word)."""
        words = [w for w in _SPLIT.split(strip_marks(heading)) if w]
        if not words or words[0] in _SKIP_FIRST or words[0] in _LETTER_NAMES:
            return []
        out: list[WordReading] = []
        for i, w in enumerate(words):
            if w in _VOWEL_NOTES:
                break
            if i:
                if not w.startswith("و") or len(w) < 3:
                    break  # only words joined by و are further headings
                w = w[1:]
            out.append(self.word(w))
        return out

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/hero-dark.webp">
    <img src=".github/assets/hero-light.webp" alt="Jadhr — the Quran reader with a word's panel open, on a laptop and a phone" width="100%">
  </picture>
</p>

<h3 align="center">Read the Quran through the roots of its words</h3>

<p align="center">
  <b>English</b> ·
  <a href=".github/readme/README.ar.md">العربية</a> ·
  <a href=".github/readme/README.fr.md">Français</a> ·
  <a href=".github/readme/README.tr.md">Türkçe</a> ·
  <a href=".github/readme/README.id.md">Bahasa Indonesia</a> ·
  <a href=".github/readme/README.ur.md">اردو</a>
</p>

<p align="center">
  <a href="#what-you-can-do">Features</a> ·
  <a href="#a-two-minute-guide">Guide</a> ·
  <a href="#trust-every-word-to-its-source">Sources</a> ·
  <a href="#open-data-and-api">API</a> ·
  <a href="#run-it-yourself">Run it</a> ·
  <a href="#get-help-and-take-part">Help</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-AGPL--3.0-a8682c" alt="Licence: AGPL-3.0"></a>
  <a href="https://github.com/omarkhishma/JudhurQuran/actions/workflows/ci.yml"><img src="https://github.com/omarkhishma/JudhurQuran/actions/workflows/ci.yml/badge.svg?branch=build/vision" alt="CI"></a>
  <img src="https://img.shields.io/badge/interface-%D8%A7%D9%84%D8%B9%D8%B1%D8%A8%D9%8A%D8%A9%20%C2%B7%20English-2b62ce" alt="Interface: Arabic and English">
</p>

---

> **Status:** Jadhr is not online publicly yet. To hear when it opens, watch this repository (Watch → Custom → Releases). Until then you can [run it on your own machine](#run-it-yourself).

**Jadhr (جذر, "root")** is an open platform for reading the Quran word by word. In Arabic, most words grow out of a root of three or four letters: *ر ح م* gives *raḥma* (mercy), *raḥīm* (merciful), *al-Raḥmān*, *arḥām* (wombs) and more. Jadhr makes that hidden family visible. Tap any word in the mushaf and you see its root, its pattern, its meaning in this verse from the classical sources, every other place its family appears, and what ten classical lexicons say about it. Then lay the whole family out on a map.

Arabic is the first language of the interface, English the second. Everything works without an account, and nothing about you leaves your browser.

<p align="center">
  <img src=".github/assets/demo-en.gif" alt="Tapping a word opens its panel; one more tap lays its root's family on the map editor; a mind map of the root follows" width="100%">
</p>

## What you can do

### Read with every word open

The full mushaf in the King Fahd Complex's Uthmanic Hafs script, kept exactly as published and checked on every load. Read by sūra, juzʾ or the 604 pages of the printed mushaf. Tap a word to open its panel, tap a verse to open its tafsir, and listen verse by verse in a dozen recitations.

<table>
  <tr>
    <td valign="top" width="50%"><img src=".github/assets/screens/en-reader.webp" alt="The reader with the word al-Raḥmān selected and its panel open"></td>
    <td valign="top" width="50%"><img src=".github/assets/screens/en-tafsir.webp" alt="The Throne Verse with its tafsirs side by side"></td>
  </tr>
  <tr>
    <td valign="top"><b>The word panel.</b> Root, pattern (wazn), part of speech, how often it occurs, its meaning at this exact place, the word-by-word gloss, and six layers of meaning: contextual, lexical, semantic, morphological, grammatical, and readings and spelling.</td>
    <td valign="top"><b>Tafsir side by side.</b> Seven tafsirs, from al-Ṭabarī to al-Muyassar, with up to three compared at once, translations, and the passages of the classical tafsir books on the verse.</td>
  </tr>
</table>

### Understand a root and its family

<table>
  <tr>
    <td valign="top" width="50%"><img src=".github/assets/screens/en-root.webp" alt="The root r-ḥ-m page: 339 places, 313 verses, 62 sūras, 9 forms"></td>
    <td valign="top" width="50%"><img src=".github/assets/screens/en-dictionary.webp" alt="The root ʿ-l-m in the dictionary with its ten lexicons"></td>
  </tr>
  <tr>
    <td valign="top"><b>Root pages.</b> How many times the root occurs, in how many verses and sūras, its original meaning from Ibn Fāris, the family grouped by pattern, and a concordance of every place.</td>
    <td valign="top"><b>The dictionary.</b> 13,076 roots across ten classical lexicons, from al-Khalīl's <i>al-ʿAyn</i> to <i>Lisān al-ʿArab</i>, <i>Tāj al-ʿArūs</i> and Lane's <i>Lexicon</i>, each article shown as its author wrote it.</td>
  </tr>
</table>

### Draw it as a map

<table>
  <tr>
    <td valign="top" width="50%"><img src=".github/assets/screens/en-editor.webp" alt="The map editor with root, pattern, word and verse cards"></td>
    <td valign="top" width="50%"><img src=".github/assets/screens/en-mindmap.webp" alt="A radial mind map of the root r-ḥ-m"></td>
  </tr>
  <tr>
    <td valign="top"><b>The map editor.</b> An open canvas of root, pattern, word, verse and note cards. Build maps by root, by topic or by meaning (near-synonyms with the classical "difference" notes, opposites, fields). Save them, share them for comments, publish, fork, cite by version, and export as an image or JSON.</td>
    <td valign="top"><b>Mind maps.</b> Any word or root as a radial map: the root at the centre, its patterns around it, its most frequent words under each pattern, then topics and related words.</td>
  </tr>
</table>

### Search, ask, measure

<table>
  <tr>
    <td valign="top" width="50%"><img src=".github/assets/screens/en-search.webp" alt="Search for 'patience' with results by word, meaning and source"></td>
    <td valign="top" width="50%"><img src=".github/assets/screens/en-ask.webp" alt="Ask the Quran: how many times is mercy mentioned? Answer: 114"></td>
  </tr>
  <tr>
    <td valign="top"><b>Search by word, root or meaning.</b> In Arabic or English, with or without diacritics, by root letters, or by meaning: an open model running on our own server finds verses close in sense. Filter by the Quran, tafsir, dictionaries, hadith, books or your own texts.</td>
    <td valign="top"><b>Ask the Quran.</b> Questions in plain Arabic or English: how often, where, what it means, the difference between two words, the verses on a topic. Answers come from the data and the sources only, and show how the question was understood so you can correct it.</td>
  </tr>
  <tr>
    <td valign="top" width="50%"><img src=".github/assets/screens/en-stats.webp" alt="The Quran in numbers: 77,429 words, 6,236 verses, 1,642 roots"></td>
    <td valign="top" width="50%"><img src=".github/assets/screens/en-hadith.webp" alt="Ṣaḥīḥ al-Bukhārī, hadith 1, with its chain of narrators"></td>
  </tr>
  <tr>
    <td valign="top"><b>The Quran in numbers.</b> Counts and distributions, Meccan and Medinan, patterns and relations, heatmaps, networks and similarity matrices, each with its table. Descriptive only: no "numerical miracles".</td>
    <td valign="top"><b>Hadith and classical books.</b> The Six Books and the Muwaṭṭaʾ with their narrators, and 37 classical books, every word open to its root and the same dictionary.</td>
  </tr>
</table>

### On your phone, in light or dark

<table>
  <tr>
    <td valign="top" width="33%"><img src=".github/assets/screens/en-phone-word.webp" alt="The word panel as a sheet on a phone"></td>
    <td valign="top" width="33%"><img src=".github/assets/screens/en-phone-dark.webp" alt="The reader on a phone in the dark theme"></td>
    <td valign="top" width="33%"><img src=".github/assets/screens/en-phone-root.webp" alt="A root page on a phone"></td>
  </tr>
</table>

### And more

- **Your library.** Paste a text, a web page or a PDF and read it word by word with the same panel. Your texts stay in your browser.
- **Study.** A word of the day, curated sets, a review deck for roots, and a path through the Quran's vocabulary. No streaks and no guilt.
- **Notebook.** Notes on words, roots and verses, with backlinks and the trail of what you looked at.
- **Classroom.** Teachers open a class, set lessons, and build a lesson's map with their students, who propose cards for the teacher to confirm.
- **Corrections.** See something wrong? Propose a correction from the word itself; an editorial board reviews it, and merged changes carry their credit.
- **Accounts are optional.** Sign in only to sync between devices. Whatever you did before signing in comes with you.

## A two-minute guide

1. **Open a sūra** from the home page or the contents list, or type a verse number such as `2:255`.
2. **Tap a word.** The panel shows its root (for example *ر ح م*), its pattern, and how many times it occurs. Read its meaning here first, then the layers below it.
3. **Follow the family.** Tap the root to see every word built from it and every verse where each one occurs.
4. **Tap a verse number** to read its tafsir. Choose "side by side" to compare up to three.
5. **Draw it.** Press "Open in graph editor" in the word's panel; the root, its patterns, its words and the verse land on a map you can keep.
6. **Search or ask** from the bar at the top: a word, a root (`ر ح م` or `rhm`), a meaning in English, or a question like *"How many times is mercy mentioned?"*

Keyboard: `⌘K` / `Ctrl+K` opens search anywhere.

## Trust: every word to its source

The subject deserves care, so the platform keeps a few rules that never bend:

- **The Quran's text is verbatim.** It is the King Fahd Complex's Hafs edition, never edited or normalised, and its hash is checked every time it loads.
- **No generated religious content.** Meanings, tafsir and glosses come only from named human sources and are shown as written, with the source on screen. No language model writes any of it.
- **Disagreements are shown, not hidden.** When sources differ, each view appears with its attribution. Particles get "no root" rather than an invented one.
- **Statistics describe, they do not preach.** Counts and distributions only.
- **Your data is yours.** No ads, no tracking and no cookies. Notes, texts and reading history stay in your browser unless you choose to sync.
- **Accessible.** WCAG 2.1 AA in both themes, full keyboard use, screen-reader labels, 44-pixel touch targets, and right-to-left layout throughout.

Every source, with its licence quoted from its own page, is listed on the site's *Sources* page and in [data/sources.yaml](data/sources.yaml) and [data/licences.yaml](data/licences.yaml). The main ones are the King Fahd Glorious Quran Printing Complex (text and font), the Quranic Arabic Corpus (morphology), Tanzil, the Quranic Universal Library and QuranEnc (tafsir and translations), the OpenITI corpus (books and lexicons), Lane's *Lexicon* via Perseus, the hadith collections, and EveryAyah (recitations).

## Open data and API

Jadhr is built on its own database and one API, made from open sources and checked against each other.

- **A public REST API** with more than 200 endpoints: verses, words, roots, patterns, the dictionary, tafsir, hadith, books, topics, relations, statistics, search and questions. Its OpenAPI reference is served at `/api/v1/docs`.
- **Dataset releases** with a manifest and checksums: JSON Lines and CSV, and the lexicon as TEI Lex-0 and LMF. Each release is recorded once and can be cited by version.
- **A transparency page** with live coverage, open review items and disagreements, every number counted from the data.

## Run it yourself

You need Docker, Node.js 24 with pnpm, and Python 3.13 with [uv](https://docs.astral.sh/uv/).

```bash
docker compose up -d                 # PostgreSQL (port 5442) and OpenSearch (port 9201)
uv sync --all-packages               # the Python workspace
pnpm install                         # the web app

uv run jadhr-pipeline build          # build the dataset from the pinned sources in data/raw/
uv run python -m jadhr_api.loader data/build/2026.10.0 data/sources.yaml

uv run uvicorn jadhr_api.main:app --port 8000   # the API
pnpm dev                                        # the site, on http://localhost:3210
```

The raw sources are licensed downloads and are not stored in this repository; [data/sources.yaml](data/sources.yaml) names each file with its address and SHA-256. Search by meaning needs the embedding service (`uv run python -m jadhr_embed fetch`, then `serve`); without it, search answers by words and says so.

- **Contributing and development:** [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md)
- **Hosting it in production:** [.github/SELF-HOSTING.md](.github/SELF-HOSTING.md)

**Built with** Next.js and React (TypeScript), FastAPI (Python), PostgreSQL, OpenSearch, an open multilingual embedding model in ONNX, and Caddy.

## Get help and take part

- **Questions, ideas, how-tos:** [Discussions](https://github.com/omarkhishma/JudhurQuran/discussions), in Arabic or English (other languages are welcome too).
- **A bug, or a wrong root, meaning or count:** [open an issue](https://github.com/omarkhishma/JudhurQuran/issues/new/choose). The forms ask for the verse or word so it can be checked against the sources.
- **A security problem:** report it privately, as [SECURITY.md](.github/SECURITY.md) explains.
- **Code, data and translations:** read [CONTRIBUTING.md](.github/CONTRIBUTING.md). Scholars of Arabic, tafsir and hadith are especially welcome to review what the platform shows.

## Licence

The code is free software under the [GNU Affero General Public License v3.0](LICENSE): you may use, study, change and share it, and if you run a changed version as a public service, you offer its source to the people who use it.

The data is not covered by that licence. Each source keeps its own terms, quoted from its own page in [data/licences.yaml](data/licences.yaml) and listed on the site's Sources page; the patterns (awzān) this project derives are CC BY-SA 4.0. The Quranic text and the Uthmanic Hafs font belong to the King Fahd Complex and are used under its terms.

If Jadhr helps you, a ⭐ helps others find it.

<p align="center"><sub>«الجيم والذال والراء أصلٌ واحدٌ، وهو الأصل من كلِّ شئ» — Ibn Fāris, <i>Maqāyīs al-Lugha</i> 1:436</sub></p>

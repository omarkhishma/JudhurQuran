# Contributing to Jadhr

Thank you for helping. Jadhr is a platform for reading the Quran through the roots of its words, and every contribution, from a corrected root to a translated label, reaches readers directly. You can write to us in Arabic or English, and everyone here follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to help

| You are… | You can… |
|---|---|
| A reader | Report a wrong root, meaning, count or verse reference with the "Content correction" issue form, or from the word's panel on the site. |
| A scholar of Arabic, tafsir or hadith | Review what the platform shows: the patterns (awzān), the term cards, the topics and the meaning relations. Open a Discussion and say what you would like to review. |
| A translator | Improve the interface's Arabic and English in `apps/web/src/messages/ar.json` and `en.json`, or the READMEs in `.github/readme/`. |
| A developer | Fix a bug or build an accepted proposal. Start with an issue so the approach can be agreed first. |

## The rules that never bend

Every change must keep these. A pull request that breaks one is not merged, however good the rest is.

1. **The Quranic text is the King Fahd Complex's file, verbatim.** It is hash-checked on every load. Never normalise, re-spell or edit the stored text; derived forms (a bare spelling for search, for example) live beside it and are labelled.
2. **No generated religious content.** Meanings, tafsir and glosses come only from cited sources and are shown verbatim with their source. The project's own words are interface copy and plain grammar explanations (`apps/web/src/lib/terms.ts`), and those are marked for expert review.
3. **Disagreements are shown with attribution.** Particles get "no root", never a pseudo-root.
4. **Descriptive statistics only.** Counts and distributions, no numerical-miracle claims.
5. **No tracking, ads or cookies.** A reader's data stays in their browser unless they choose to sync.
6. **Accessible and bidirectional.** WCAG 2.1 AA in both themes, 44 px touch targets, full keyboard use, right-to-left first.

## Repository layout

| Path | What it is |
|---|---|
| `apps/web` | The site: Next.js 16, React, TypeScript. Arabic at `/`, English at `/en`. |
| `services/api` | The API: FastAPI, Alembic migrations (hand-written SQL), and the dataset loader. |
| `services/embed` | The embedding service for search by meaning (a pinned open model as ONNX). |
| `pipeline` | Builds the dataset from the pinned raw sources in `data/raw/`. |
| `packages/arabic-py`, `packages/arabic-spec` | Arabic normalisation, Buckwalter, root parsing, and the one normalisation spec both languages follow. |
| `data/*.yaml` | The source registries: every source with its URL, SHA-256 pin and licence. |
| `infra/` | The production Docker Compose file and Caddyfile. |

Next.js 16 differs from older versions; when in doubt, read the guides shipped in `apps/web/node_modules/next/dist/docs/`.

## Set up

Requirements: Docker, Node.js 24 with pnpm (`corepack enable`), Python 3.13 with [uv](https://docs.astral.sh/uv/), and Java 11+ only if you build dataset releases.

```bash
cp .env.example .env                 # every variable is explained inside
docker compose up -d                 # PostgreSQL 17 on 5442, OpenSearch on 9201
uv sync --all-packages               # every workspace package (plain `uv sync` drops the members)
pnpm install
```

### Get the data

The raw sources are licensed downloads and are not in the repository. `data/sources.yaml`, `data/lexica.yaml` and `data/recitations.yaml` list each file with where to get it and its SHA-256; place them under `data/raw/` as named there. Then:

```bash
uv run python -m jadhr_embed fetch            # once: the pinned embedding model (sha256-checked)
uv run jadhr-pipeline build                   # fails on any pin drift
uv run python -m jadhr_api.loader data/build/2026.10.0 data/sources.yaml
```

The loader rebuilds the search index after each load. To rebuild it alone: `uv run python -m jadhr_api.searchindex reindex`.

### Run

```bash
uv run python -m jadhr_embed serve            # port 8010, search by meaning (optional)
uv run uvicorn jadhr_api.main:app --port 8000 --reload --reload-dir services/api/src --reload-dir packages/arabic-py/src
pnpm dev                                      # http://localhost:3210
```

## Checks before a pull request

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
uv run ruff check packages pipeline services && uv run ruff format --check packages pipeline services
JADHR_REQUIRE_DATA=1 uv run pytest packages/arabic-py pipeline services/api services/embed -q
```

Without the data, run pytest without `JADHR_REQUIRE_DATA=1`: data-dependent tests then skip and say why. CI runs the same lint, types, unit tests, production build and container images.

Always try a web change in the production build (`pnpm build` then `pnpm exec next start`), not only in dev mode, which hides caching and routing problems.

### End-to-end and accessibility tests

The Playwright suite (with axe) runs against the production build and a loaded API:

```bash
# the API, with limits raised because every test browser shares one address
JADHR_MAIL_BACKEND=dev JADHR_RATE_LIMIT_PER_MINUTE=100000 JADHR_MAIL_PER_IP_PER_HOUR=100000 \
JADHR_ACCOUNT_RATE_PER_MINUTE=100000 JADHR_INTAKE_ALLOW_PRIVATE=1 \
  uv run uvicorn jadhr_api.main:app --port 8000

cd apps/web
pnpm build && JADHR_REVALIDATE_SECRET=e2e pnpm exec next start --port 3215
E2E_REVALIDATE_SECRET=e2e E2E_BASE_URL=http://localhost:3215 pnpm exec playwright test
```

Never set `JADHR_INTAKE_ALLOW_PRIVATE` in production.

## Working conventions

- **UI changes** are checked at 1440 px and 390 px wide, in the light and dark themes, in Arabic and English. Include screenshots in the pull request.
- **Arabic strings** are compared after Unicode NFC. Do not trust combining marks typed into source code; build them from code points.
- **New interface text** goes into both `ar.json` and `en.json`. Arabic comes first and is written for Arabic readers, not translated word for word from English.
- **Scripts that patch files** check how many matches they made; a silent non-match has caused bugs before.
- **One change per commit**, with a message that says what changed and why.
- **New data sources** need an entry in the right registry with the URL, the SHA-256 pin and the licence quoted from the source's own page, plus an entry in `data/licences.yaml`. A test fails when a source has no licence entry.

## Pull requests

1. Open an issue or a Discussion first for anything larger than a small fix.
2. Branch from the default branch and keep the change focused.
3. Fill in the pull request template: what changed, how you checked it, and screenshots for UI.
4. A maintainer reviews it. Content changes may also wait for a scholar's review.

Code you contribute is published under the project's licence, the [GNU AGPL v3.0](../LICENSE). Data keeps the licence of its source.

## Getting help

Ask in [Discussions](https://github.com/omarkhishma/JudhurQuran/discussions). See also [SUPPORT.md](SUPPORT.md).

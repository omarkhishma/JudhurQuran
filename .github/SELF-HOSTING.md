# Hosting Jadhr

This guide runs the whole platform on one server with Docker Compose: `infra/compose.prod.yml` and `infra/Caddyfile`. Every variable is explained in [.env.example](../.env.example).

Before you publish anything, read the licence of every source you load (`data/sources.yaml`, `data/licences.yaml`, and the site's Sources page). Several are non-commercial or ask that each copy follow their latest version.

## What runs

| Service | Role |
|---|---|
| `caddy` | HTTPS with automatic certificates, compression; routes `/api/v1/*` to the API and everything else to the site; blocks `/api/revalidate` from outside |
| `web` | The Next.js server. Pages render on first request and stay cached until the next data release |
| `api` | FastAPI, read-only for content, with ETags and long cache headers |
| `db` | PostgreSQL 17. The `content` schema is reloaded atomically per dataset release |
| `search` | OpenSearch: a derived index, rebuilt from PostgreSQL whenever needed |
| `embed` | The embedding service for search by meaning (an open multilingual model, 8-bit ONNX), reached only by the API. It downloads the model (~580 MB, SHA-256 checked) on first start |
| `backup` | Daily dumps of the readers' schemas, each removed before it is 14 days old |
| `monitor` | Checks the public pages every five minutes; can post failures to a webhook |
| `loader` (one-off) | Migrations, the atomic load of a dataset build, the search reindex, then the web cache expiry |

Two networks keep things apart: `edge` (caddy, web, api, loader) and `back` (api, db, search, embed, loader, monitor, backup). The site reaches the API and nothing behind it.

## Requirements

- A server with Docker: 2 vCPU and 6 GB of RAM is enough (OpenSearch takes a 1 GB heap by default, `SEARCH_HEAP` to change it; the embedding service about 0.8 GB).
- A domain pointed at the server, with ports 80 and 443 open.
- A dataset build (below), made on a workstation that has the raw sources.

## 1 · Configure

Create `.env.production` on the server (never commit it):

```
POSTGRES_PASSWORD=<long random>
APP_DB_PASSWORD=<long random>     # the API's own database role, never the superuser
REVALIDATE_SECRET=<long random>   # the same value reaches web and loader
INTERNAL_TOKEN=<long random>      # the site's server renders send it and skip the per-address limit
DATA_KEY=<openssl rand -base64 32> # encrypts synced records; keep a copy off the server
PUBLIC_URL=https://<domain>
SITE_ADDRESS=<domain>             # Caddy then obtains and renews certificates itself
DATASET_VERSION=2026.10.0
```

`DATA_KEY` is required for accounts and for the migrations. Losing it loses every synced record, and it must never be rotated without a re-encryption step.

## 2 · Build the dataset (on a workstation)

```bash
uv run python -m jadhr_embed fetch            # once: the pinned model for the verses' vectors
uv run jadhr-pipeline build                   # fails on any pin drift
uv run python -m jadhr_pipeline.validation    # the cross-source validation report
JADHR_REQUIRE_DATA=1 uv run pytest packages/arabic-py pipeline services/api -q
```

Copy `data/build/<version>/` and `data/sources.yaml` to the same paths in the server's checkout.

## 3 · First start

```bash
docker compose -f infra/compose.prod.yml --env-file .env.production up -d db search
docker compose -f infra/compose.prod.yml --env-file .env.production run --rm loader
docker compose -f infra/compose.prod.yml --env-file .env.production up -d --build
```

The loader runs the migrations, creates the API's own database role, then loads the data. On this first run it reports that it could not expire the web cache, because the site is not up yet; later loads report `ok (200)`.

## 4 · Check it

```bash
for p in / /about /quran/2/255 /word/2:255:23 /roots/%D8%B9%D9%84%D9%85 /en/word/1:1:1 \
  "/search?q=%D8%B5%D8%A8%D8%B1" /api/v1/meta /sitemap/core.xml /robots.txt; do
  curl -s -L -o /dev/null -w "%{http_code} redirects=%{num_redirects} $p\n" "https://<domain>$p"; done
```

Every line must read `200 redirects=0`. `https://<domain>/api/v1/meta` shows the loaded dataset version. For search by meaning, `/api/v1/search?q=…` answers with `"semantic": {"status": "ok"}`; `unavailable` means the embedding service is down or still downloading its model, and search then answers by words and says so.

The monitor runs this same check every five minutes. Set `ALERT_WEBHOOK` (a Slack-style `{"text": …}` hook) to be told when something fails. Errors are counted by day with nothing about who met them, and kept thirty days.

## Releasing new content

1. Build and validate the new dataset version; keep the previous `data/build/<version>/`.
2. Copy it to the server, set `DATASET_VERSION`, run the loader. The load is one transaction: a failure leaves the previous release serving.
3. The loader expires the web cache; the API picks up the new release within 30 seconds.
4. If a CDN sits in front of Caddy, purge it: pages are cached for a day.

Rollback: run the loader with the previous version's directory.

## Releasing new code

`git pull`, then `docker compose … up -d --build`. When the API's behaviour or payloads changed, also expire what the site cached:

```bash
docker compose -f infra/compose.prod.yml --env-file .env.production run --rm loader python -m jadhr_api.loader --revalidate
```

## Search index

OpenSearch holds only derived data. If it is down, search answers from PostgreSQL and says so. Rebuild it at any time; new indices are checked against PostgreSQL before the aliases move:

```bash
docker compose -f infra/compose.prod.yml --env-file .env.production run --rm loader python -m jadhr_api.searchindex reindex
docker compose -f infra/compose.prod.yml --env-file .env.production run --rm loader python -m jadhr_api.searchindex status
```

## Accounts (optional)

Everything works without accounts. To let readers sign in and sync:

1. Set `DATA_KEY` (above).
2. E-mail links: an SMTP provider with SPF and DKIM on your domain; `MAIL_BACKEND=smtp`, `MAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`. Until then the sign-in sheet says sign-in is not available, and nothing else changes.
3. Google (optional): a web OAuth client with the redirect URI `https://<domain>/auth/oidc/google`; `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
4. Apple (optional): a Services ID with the return URL `https://<domain>/api/auth/apple` and a Sign in with Apple key; `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (the .p8 contents, newlines as `\n`).
5. Editors for the review queue: once a person has signed in, `docker compose -f infra/compose.prod.yml --env-file .env.production run --rm loader python -m jadhr_api.roles <email> editor` (or `admin`, who can then appoint others in the app).

The API purges daily what the privacy page promises: expired links and sessions, replaced versions after 30 days, shared lookups after a year.

## Dataset releases

A dataset release is the redistributable part of a build: `data/release/<version>/`, a `MANIFEST.json` and its files (JSON Lines, CSV, and the lexicon as TEI Lex-0 and LMF). It is built once, recorded once and published once; the database refuses any change to a recorded release.

```bash
uv run python -m jadhr_pipeline.lexicon_xml fetch-jing      # once; Jing checks the TEI files and needs Java 11+
uv run python -m jadhr_pipeline.release <version>
# copy data/release/<version>/ to the server, then:
docker compose -f infra/compose.prod.yml --env-file .env.production run --rm loader python -m jadhr_api.releases record /data/release/<version>
docker compose -f infra/compose.prod.yml --env-file .env.production run --rm loader python -m jadhr_api.releases publish <version>
```

Files under a hold in the manifest (`publication_hold`) stay listed with their reason and are not served. Keep `data/release/<version>/` for good: a recorded release whose folder is gone answers 410, and its citation names those bytes.

## Things that bite

- **A CDN or load balancer in front of Caddy**: every per-address limit reads the first `X-Forwarded-For` entry, which Caddy writes itself. Set Caddy's `trusted_proxies` to the service's published ranges first, or every reader will share one limit.
- **`HOSTNAME=0.0.0.0`** must stay in the web image. Docker sets `HOSTNAME` to the container id, and the Arabic pages then redirect in a loop.
- **`JADHR_API_ORIGIN` is baked into the web build.** Behind Caddy it is not used, but a deploy without Caddy must build with the right origin.
- **The revalidation secret** must be identical on `web` and `loader`, or pages keep the old release for up to a day.
- **Backups**: the `content` schema is reproducible from `data/build/<version>`, so keep those directories. The readers' schemas are dumped daily into the `account_backups` volume; copies kept off the server should follow the same fourteen days, because the privacy page states that period.
- **Logs**: Caddy's access log is the only request log (the page without its query string, the address shortened), rolled daily and kept six days. The API writes no access log.

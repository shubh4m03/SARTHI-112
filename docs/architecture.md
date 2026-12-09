# Architecture

One container, one process. FastAPI (uvicorn, one worker) serves `/api/*` and the built React app for every other path (SPA fallback, `no-cache` on `index.html`, immutable cache on hashed assets, gzip). It is hosted on Railway's trial with a volume at `/data` for the SQLite file, with Render's free tier as the fallback, and costs Rs 0. The same `Dockerfile` runs unchanged on Cloud Run, Render or Fly.io.

```mermaid
flowchart TB
  subgraph Browser
    H[Home] --> CK[/check/]
    H --> W[/witness/]
    CK --> CP[/c/:id shared card<br/>polls every 10 s with ETag/]
    W --> CP
    CON[/console/]
  end
  subgraph Host[Container on Railway: FastAPI, uid 10001]
    SEC[Security middleware: headers, body cap, rate limits]
    CHK[POST /api/check]
    TR[POST /api/transcribe]
    AN[POST /api/witness/analyze]
    CL[POST /api/witness/clarify]
    SH[POST /api/witness/share]
    CARD[GET /api/cards/:id]
    CNS[/api/console/* bearer token/]
  end
  CK --> CHK --> G1[Gemini: extract claims] --> GR[grounding] --> MT[registry match] --> ST[(SQLite cards)]
  W --> TR --> FF[ffmpeg → FLAC] --> G2[Gemini: transcribe]
  W --> AN --> G3[Gemini: extract ∥ vision] --> VE[verify engine] --> RU[rules] --> TOK[HMAC analysis_token]
  CL --> RU
  SH --> ST
  CP --> CARD --> DS[derive_status + risk_policy] --> ST
  CON --> CNS --> RC[(SQLite alert chains)]
  DS --> RC
```

## Layers

| Layer | Modules | LLM? |
|---|---|---|
| Perception | `gemini/client.py`, `gemini/guard.py`, `gemini/structured.py`, `gemini/tasks.py`, `gemini/prompts.py` | Yes. Gemini Developer API (free tier). Schema-validated, one fix-up retry, one move to the fallback model when busy, 10-minute cache, daily call cap, fail closed. |
| Verification | `verify/grounding.py`, `verify/location.py`, `verify/crossmodal.py`, `verify/injection.py`, `verify/engine.py` (location is phone GPS only) | No |
| Official truth | `domain/registry.py` (`derive_status`), `domain/matching.py`, `domain/seed.py` | No |
| Decisions | `domain/risk_policy.py`, `rules/card.py` (priority, question, script), `rules/firstaid.py`, `rules/labels.py`, `data/firstaid.json` | No |
| Storage | `repo/` package: `Repo` protocol and factory (`REPO_BACKEND`), `MemoryRepo` for tests, `SqliteRepo` (stdlib `sqlite3`, WAL, transactional chain appends, expiry purge, daily Gemini call counter) | No |
| API | `routers/*`, `security.py`, `main.py` | No |

## Data lifecycle

| Data | Where | Lifetime |
|---|---|---|
| Voice, photo | Request memory only | One request |
| Transcript / typed text | Browser; sent once to `/api/witness/analyze` or `/api/check` | Full text not stored. A check card keeps short quotes found in the message's own words (see below) |
| Verified witness state | Signed `analysis_token` held by the browser | 30 min |
| Card | SQLite `cards`, keyed by `sha256(id)`. Every `/api/check` stores one (claim fields with their status, grounded quotes, coarse `your_location` when matched by GPS); a Witness card only on Share (every field, location and the shared GPS fix) | 24 h (expired = not found; purged at startup and periodically) |
| Alert chains | SQLite `chains` (demo sample bulletins, seeded idempotently at startup) | Until reset |
| Gemini call count | SQLite `gemini_usage`, one row per IST day | Kept for a short window, then purged. Per day only on a persistent volume; with `DB_PATH` in a temp dir it restarts at 0 on each boot (samples then always use fixtures) |
| Per-client Gemini allowance | Process memory, keyed by a salted hash of the client address | One IST day (lost on restart) |
| AI answer cache | Process memory, keyed by an input hash | 10 min |

## Hosting and startup

| Step | What happens |
|---|---|
| Build | Railway builds the multi-stage `Dockerfile` (`railway.json`): Node builds the React app, then a `python:3.12-slim` image with ffmpeg. |
| Start | `scripts/docker-entrypoint.sh` runs as root only to create and chown the `DB_PATH` directory (the platform mounts the volume root-owned), then `setpriv` drops to uid 10001 and execs uvicorn on `$PORT` with one worker. |
| Config | `app/config.py` reads `GEMINI_API_KEY`, `CARD_HMAC_KEY` and `CONSOLE_ADMIN_TOKEN` from the platform's environment variables and refuses to start if one is missing. |
| Ready | Startup purges expired cards and seeds the demo bulletins idempotently, so an empty or ephemeral disk still gives a working demo. No Gemini call is made at startup. |
| Health | The platform probes `/api/healthz` (no Gemini call). One replica, restart on failure. |
| Verify | `scripts/smoke_test.sh <url>` after each deploy. |

## Key decisions

See [decisions.md](decisions.md).

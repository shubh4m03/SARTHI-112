# Architecture

One Cloud Run service. FastAPI serves `/api/*` and the built React app for every other path (SPA fallback, `no-cache` on `index.html`, immutable cache on hashed assets, gzip).

```mermaid
flowchart TB
  subgraph Browser
    H[Home] --> CK[/check/]
    H --> W[/witness/]
    CK --> CP[/c/:id shared card<br/>polls every 5 s with ETag/]
    W --> CP
    CON[/console/]
  end
  subgraph CloudRun[Cloud Run: FastAPI]
    SEC[Security middleware: headers, body cap, rate limits]
    CHK[POST /api/check]
    TR[POST /api/transcribe]
    AN[POST /api/witness/analyze]
    CL[POST /api/witness/clarify]
    SH[POST /api/witness/share]
    CARD[GET /api/cards/:id]
    CNS[/api/console/* bearer token/]
  end
  CK --> CHK --> G1[Gemini: extract claims] --> GR[grounding] --> MT[registry match] --> ST[(Firestore cards)]
  W --> TR --> FF[ffmpeg → FLAC] --> G2[Gemini: transcribe]
  W --> AN --> G3[Gemini: extract ∥ vision] --> VE[verify engine] --> RU[rules] --> TOK[HMAC analysis_token]
  CL --> RU
  SH --> ST
  CP --> CARD --> DS[derive_status + risk_policy] --> ST
  CON --> CNS --> RC[(Firestore alert chains)]
  DS --> RC
```

## Layers

| Layer | Modules | LLM? |
|---|---|---|
| Perception | `gemini/client.py`, `gemini/structured.py`, `gemini/tasks.py`, `gemini/prompts.py` | Yes. Schema-validated, retried once, fail closed. |
| Verification | `verify/grounding.py`, `verify/location.py`, `verify/crossmodal.py`, `verify/injection.py`, `verify/engine.py`, `services/maps.py` | No |
| Official truth | `domain/registry.py` (`derive_status`), `domain/matching.py`, `domain/seed.py` | No |
| Decisions | `domain/risk_policy.py`, `rules/card.py` (priority, question, script), `rules/firstaid.py`, `rules/labels.py`, `data/firstaid.json` | No |
| Storage | `repo.py` (`MemoryRepo` for tests and local, `FirestoreRepo` with transactional appends) | No |
| API | `routers/*`, `security.py`, `main.py` | No |

## Data lifecycle

| Data | Where | Lifetime |
|---|---|---|
| Voice, photo | Request memory only | One request |
| Transcript / typed text | Browser; sent once to `/api/witness/analyze` | Not stored |
| Verified witness state | Signed `analysis_token` held by the browser | 30 min |
| Shared card | Firestore `cards/{sha256(id)}`: verified fields only | 24 h (TTL) |
| Alert chains | Firestore `chains/{chain_id}` | Until reset |

## Key decisions

See [decisions.md](decisions.md).

# Decisions log

Start time: **Wed Dec 9 21:39:57 IST 2026**. Hard budget 6 h, ending 03:39:57 IST.

| # | Time (IST) | Decision | Why |
|---|---|---|---|
| 1 | 21:40 | Scope = SARTHI-112 with **two modes**: **Check mode** (verify a forwarded emergency message against an official CAP alert registry) and **Witness mode** (the bystander report flow from the spec). | The time-budget block names features not in the spec (registry, CAP chains, derive_status, risk_policy, console, revocation, `/c/:id`). Read together, they describe a "check a forwarded alert" mode beside the witness flow. Both modes produce one shareable card at `/c/:id`. |
| 2 | 21:40 | CAP chain = list of CAP messages (`Alert` → `Update`* → `Cancel`?) linked by `references`. `derive_status(chain, now)` returns ACTIVE / UPDATED / CANCELLED / EXPIRED. | Mirrors CAP 1.2 `msgType` semantics used by NDMA SACHET. |
| 3 | 21:40 | Cards store the **chain id**, not a frozen status. `GET /api/cards/{id}` re-derives status on every read, so a console UPDATE/CANCEL changes every shared link. Strong ETag on the derived body; client polls every 5 s with `If-None-Match` and gets 304 when unchanged. | Revocation within 10 s without websockets. |
| 4 | 21:40 | Console = `/console` page + `/api/console/*` endpoints protected by a bearer token (`CONSOLE_TOKEN`, Secret Manager, constant-time compare). | Simplest auth that is still real for a demo "issuing authority". |
| 5 | 21:40 | The spec's responder handoff (`/h/:token`) is merged into `/c/:id`. Card ids are `secrets.token_urlsafe(16)`, with a 24 h TTL (`expireAt`). | The block replaces the handoff page with the shared card page. One share surface. |
| 6 | 21:40 | Repo interface with `MemoryRepo` (tests, local) and `FirestoreRepo` (prod), chosen by `REPO_BACKEND`. | Required by the block. Keeps CI offline. |
| 7 | 21:40 | Local Python = 3.12 via uv. Container = python:3.12-slim. | The spec pins 3.12. Machine default is 3.14. |
| 8 | 21:40 | Frontend lint = oxlint (Vite template default), not eslint. | Faster. Ships with the template. Same purpose. |
| 9 | 21:40 | Default `GEMINI_MODEL=gemini-2.5-flash`. Startup check verifies the model exists. Override at deploy. | Spec: latest Flash available. Confirm on the project at deploy time. |
| 10 | 21:40 | Cut for now: Places hospital, Cloud TTS fallback, witnesses corroboration, SACHET live fetch (fixture registry seed labelled "demo sample"). | Not in the 6 h plan. Will add only if time remains. |
| 11 | 21:40 | Fonts self-hosted via @fontsource (Inter, Fraunces for certificate headings, Noto Sans Devanagari/Gurmukhi). | CSP `font-src 'self'`; no third-party requests. |
| 12 | 21:49 | Local vitest runs from the uppercase C: path on Windows; a lowercase c: path loads vitest twice. CI on Linux is unaffected. | Tooling quirk. |
| 13 | 21:49 | shadcn primitives hand-written in `src/components/ui` (same API and style) instead of `npx shadcn init`. | Interactive CLI; saves time. |
| 14 | 22:12 | Gemini model stays `gemini-2.5-flash` (stable GA, available on the global endpoint). `gemini-3-flash-preview` works by setting `GEMINI_MODEL`; the client switches thinking config by model family. Startup checks the model in the background and logs `gemini_model_unavailable` if it is missing. | Preview models can change; GA is safer for a judged demo. |
| 15 | 22:12 | Docker daemon is not running locally, so the image is built only by Cloud Build at deploy time. A local uvicorn smoke test serving the built SPA passed: health, console, fail-closed check, CSP, gzip. | Environment. |
| 16 | 22:42 | Lean deploy override: Gemini Developer API with `GEMINI_API_KEY` from Secret Manager (`gemini-api-key`, `--set-secrets`) instead of Vertex AI; default compute service account with per-secret accessor + `datastore.user` (+ `run.builder` for source builds); secrets renamed to `card-hmac-key` and `console-admin-token`. Firestore Native in asia-south1 kept. | User override; removes aiplatform IAM and custom SA setup. |
| 17 | 22:42 | Geocoding dropped: no Maps key created. Location is GPS-only: VERIFIED by phone GPS (reason says the named place was not checked on a map), UNCONFIRMED when only a spoken place exists. Code path stays; setting `MAPS_API_KEY` re-enables it. | Override rule: drop if key setup exceeds 10 min. gcloud is not installed yet. |

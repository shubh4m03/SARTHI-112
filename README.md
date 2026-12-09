# SARTHI-112 · Live Bulletin

**Information goes stale. Actions shouldn't.**

SARTHI-112 turns emergency chaos (a panicked voice note, a blurry photo, a forwarded WhatsApp notice) into **verified, living action cards** for India's 112. A card re-checks its evidence every time it is opened, so it **updates, expires or is revoked itself, even after it has been shared.** When the internet fails, the SARTHI-112 Android app passes those cards phone-to-phone over Bluetooth.

> **Gemini understands. Evidence verifies. Rules decide. Humans act. Status stays live.**

[![CI](https://github.com/shubh4m03/SARTHI-112/actions/workflows/ci.yml/badge.svg)](https://github.com/shubh4m03/SARTHI-112/actions/workflows/ci.yml)

| | |
|---|---|
| **Live web app** | https://sarthi-112.onrender.com |
| **Android app (experimental)** | [SARTHI-112 Mesh APK, v0.1.0](https://github.com/shubh4m03/protestchat/releases/tag/v0.1.0-sarthi) · SHA-256 shown on the release page and on `/offline` |
| **Built for** | PromptWars × MACBEASE: "From Chaos to Action: The Gemini Life Bridge" |

---

## What makes it different

1. **Living status.** Cards never store a frozen verdict. `derive_status()` recomputes it from the official alert chain on every view. When the authority issues an UPDATE or CANCEL, every shared card changes within about 10 seconds.
2. **Asymmetric risk policy.** An unverified message that asks for *more* caution is treated as a reasonable precaution. An unverified, expired or contradicted message that *relaxes* safety ("all clear, return home") gets the strongest warning. A false "safe" counts as worse than a false "danger".
3. **Works when the network doesn't.** An offline-first web app (PWA), SMS to emergency contacts, and an experimental Android app that relays cards over Bluetooth with no internet, no SIM data and no sign-in.

---

## Website UI

The "Live Bulletin" design: a civic broadsheet that updates itself. Design sources: [`design/home-reference.html`](design/home-reference.html) and [`design/screens-reference.html`](design/screens-reference.html).

| Home, desktop | Home, phone |
|---|---|
| ![Home at 1440 px](docs/screenshots/home-1440-light.png) | ![Home at 390 px](docs/screenshots/home-390-light.png) |

| Report an emergency (Witness) | Check a forwarded message |
|---|---|
| ![Witness form](docs/screenshots/witness-1440-light.png) | ![Check result](docs/screenshots/check-1440-light.png) |

| Shared living card | Authority console (simulated) | Offline kit |
|---|---|---|
| ![Shared card](docs/screenshots/card-1440-light.png) | ![Console](docs/screenshots/console-1440-light.png) | ![Offline page](docs/screenshots/offline-390-light.png) |

All screens at 390 px and 1440 px, in light and dark: [`docs/screenshots/`](docs/screenshots/).

## Android app UI (SARTHI-112 Mesh)

Design mockups of the SARTHI-112 Mesh app; real device screenshots: see the release page.

| First run | Bulletin (online) | Mesh (offline) |
|---|---|---|
| ![First run](docs/screenshots/app/app-first-run.png) | ![Bulletin tab](docs/screenshots/app/app-bulletin.png) | ![Mesh tab with nearby phones](docs/screenshots/app/app-mesh.png) |

| Card detail | Verify a card | Chat |
|---|---|---|
| ![Card detail](docs/screenshots/app/app-card.png) | ![Verify](docs/screenshots/app/app-verify.png) | ![Chat](docs/screenshots/app/app-chat.png) |

The app is designed around four tabs: **Bulletin** (the live web app, locked to `sarthi-112.onrender.com`), **Mesh** (nearby phones and received cards), **Verify** (scan or paste a card) and **Chat**, with a permanent **Call 112** strip under the app bar on every screen.

---

## The problem

ERSS **112** is India's single emergency number. In the first minutes of a crash, fire or flood:

1. **Bystanders struggle to give clear information**: the exact place, how many people are hurt, what to say, often in a second language and under stress.
2. **Rumours outrun official alerts.** An old "evacuate now" forward resurfaces, or a fake "all clear" spreads. When an authority updates or cancels an alert, the forwards already sent never change.
3. **Networks fail exactly when they're needed most.**

## What SARTHI-112 does

| Mode | Input | Output |
|---|---|---|
| **Check** a forwarded message | Pasted text in any language Gemini supports, optional GPS | A shareable living card at `/c/:id`: is an official alert behind it? Is that alert active, updated, cancelled or expired? Does it apply where you are? What should you do? |
| **Report** what you see (Witness) | Voice (≤ 60 s) → editable transcript, typed text, a photo (camera or gallery), GPS | A verified incident card, a script to read to the 112 operator, one clarifying question, curated first aid, and a responder link with a QR code |
| **Live Bulletin** | Official headlines plus citizen reports approved by the authority | A front-page feed whose items carry live status stamps and expire on time |
| **Mesh** (Android) | A signed card (QR, pasted text or deep link) | Phone-to-phone relay over Bluetooth, plus messaging. The app is designed to verify signed cards offline (ECDSA P-256); the web server does not sign cards yet |

**Call 112** is visible on every screen from first paint, including loading, error, offline and expired-link states. It is never disabled, delayed or animated. SARTHI-112 **never claims to dispatch help**, and **nobody ever has to sign in.**

## How it works

```mermaid
flowchart LR
  U[Phone browser / Android app] -->|text · voice · photo · GPS| API[One container: FastAPI + React]
  API --> T[Gemini: transcribe]
  T --> X[Gemini: extract claims + verbatim quotes]
  API --> V[Gemini: vision, sees the image only]
  X --> G[Grounding: every quote must be in the user's words]
  V --> XM[Cross-modal checks]
  G --> M[Registry match: CAP alert chains]
  M --> D[derive_status: ACTIVE / UPDATED / CANCELLED / EXPIRED]
  G & XM & D --> R[Rules: risk policy, priority, script templates, first aid]
  R --> C[Living card]
  C --> H[Human confirms / answers one question]
  H --> OUT[tel:112 · share link · QR · Bluetooth mesh]
  CON[Authority console: ALERT / UPDATE / CANCEL] --> DB[(SQLite)]
  DB --> D
```

1. **Gemini understands.** Gemini only perceives: it transcribes, extracts structured claims with a verbatim quote for every value, and analyses the photo in a **separate call that never sees the user's words**, so agreement between the two counts as a second source. Output is validated against a schema (Pydantic). If that fails, the call is retried once, then **fails closed**.
2. **Evidence verifies.** Deterministic checks with no LLM involved: quote grounding (works in Devanagari, Gurmukhi and other scripts), phone GPS, words versus photo, photo recency and provenance, prompt-injection detection, and the official CAP alert chain.
3. **Rules decide.** The risk policy, priority, operator-script templates and first aid are plain code and data. Unverified facts are prefixed "Caller reports"; conflicting ones are left out.
4. **Humans act.** The user edits the transcript, answers at most one clarifying question, and calls 112.

### Verification statuses

| Status | Label shown | Produced when |
|---|---|---|
| VERIFIED | Verified | Independent evidence agrees: the official alert registry, or a phone GPS fix |
| CORROBORATED | Corroborated | Two of the user's own sources agree, such as their words and their photo |
| USER_CONFIRMED | You confirmed | The user answered the clarifying question or corrected the value |
| UNCONFIRMED | Unconfirmed | Only one source ("Caller reports"); a value not found in the user's words is excluded |
| CONFLICT | Conflict | Sources disagree, or an official alert says otherwise |
| SUPERSEDED / CANCELLED / EXPIRED | Superseded / Revoked / Expired | The authority replaced or withdrew the alert, or its validity ended |
| (offline overlay) | Offline: not re-checked | A saved card opened without a connection; its status cannot be re-checked |

Every status is shown with an SVG glyph, text and colour, never colour alone.

### Alert lifecycle

A CAP alert is a chain, `Alert → Update* → Cancel?`, linked by `references`. Cards store the chain id, never a frozen status. The shared page polls every 10 seconds (every 2 seconds in the demo) with `If-None-Match`, and gets a `304` when nothing has changed. Invalid chains (dangling references, messages after a cancel) are rejected.

---

## Evaluation criteria

| Criterion | How SARTHI-112 meets it | Evidence |
|---|---|---|
| **Problem-statement alignment** | Unstructured input (voice, text, image, live location) becomes structured, verified output (incident card, checklist, alert verdict, operator script, headline) before any action is suggested. It is accessible and secure, and deployed as one portable container | [Requirement mapping](#requirement-mapping) |
| **Code quality** | One schema package as the single source of truth; deterministic layers kept separate from the LLM; ruff (extended rule set, every exception documented) + mypy `--strict`; TypeScript strict + oxlint with warnings as errors; pinned dependencies; a decisions log; every gate in one command (`make check`, `npm run check`) | [`backend/app/schemas/`](backend/app/schemas/), [`Makefile`](Makefile), [`backend/pyproject.toml`](backend/pyproject.toml), [`frontend/.oxlintrc.json`](frontend/.oxlintrc.json), [`CONTRIBUTING.md`](CONTRIBUTING.md), [`docs/architecture.md`](docs/architecture.md), [`docs/decisions.md`](docs/decisions.md) |
| **Security** | Strict CSP and HSTS; uploads checked by magic bytes and re-encoded; in-memory media processing; per-IP rate limits; HMAC-signed state; hashed share ids; secrets only in environment variables; gitleaks in CI; prompt-injection isolation; non-root container; optional settings never block startup | [`SECURITY.md`](SECURITY.md) |
| **Efficiency** | Initial JS budget of 170 kB gzip, enforced in CI; lazy-loaded routes; ETag/304 polling that pauses in hidden tabs; extraction and vision run concurrently; a 10-minute answer cache; minimal thinking; a fallback model; small inputs; a service worker for the app shell | `frontend/scripts/size-budget.mjs`, [Cost & hosting](#cost--hosting) |
| **Testing** | 500+ backend pytest tests (97% coverage, CI floor 80%); 370+ frontend vitest tests, including axe checks; initial JS about 151 kB gzip against the 170 kB budget; a 30-case benchmark; a live revocation integration test; a smoke test against the live URL | `backend/tests`, `frontend/src/test`, [`BENCHMARK.md`](BENCHMARK.md) |
| **Accessibility** | Zero axe violations; skip link, landmarks and labels; `aria-live` status updates; focus management; targets of at least 48 px (Call 112 at least 56 px); AA contrast in light and dark; 125% large-text mode; reduced motion; works at 320 px | [`ACCESSIBILITY.md`](ACCESSIBILITY.md) |

## Requirement mapping

| # | Requirement | Where it is met |
|---|---|---|
| 1 | Unstructured input: text, voice, image or live data | `/witness`: voice (MediaRecorder → ffmpeg → Gemini), text, camera or gallery photo, Geolocation API. `/check`: pasted forwards plus GPS |
| 2 | Gemini turns it into structured output | Gemini with a Pydantic response schema → claims, incident extraction, image analysis. Rules then build the card, checklist, alert verdict and operator script |
| 3 | Output verified before any action is suggested | `verify/` (grounding, cross-modal, injection, provenance), `derive_status`, the risk policy. The user also confirms the transcript before analysis |
| 4 | User-friendly, accessible, secure | EN / हिंदी / ਪੰਜਾਬੀ interface; understands input in any language Gemini supports; read-aloud; Speak-for-me mode; [`ACCESSIBILITY.md`](ACCESSIBILITY.md); [`SECURITY.md`](SECURITY.md) |
| 5 | Deployed | One portable Dockerfile, live at https://sarthi-112.onrender.com. It runs unchanged on Cloud Run; see [Cost & hosting](#cost--hosting) for why it isn't hosted there |

## Google services used

| Service | Role |
|---|---|
| **Gemini API** (`google-genai`, v1beta, free tier) | Three perception jobs: **multilingual transcription**, **grounded claim extraction** with verbatim quotes, and **independent scene vision**, all returning structured JSON. Primary model `gemini-3.1-flash-lite`, fallback `gemini-3.5-flash-lite` (the 2.5 models are no longer available to new keys). Configured only in `backend/app/config.py` |

Gemini never decides what people are told; deterministic rules do.

---

## When the network fails

**Web app (PWA), after one online visit:**

- The app shell, Call 112, emergency numbers (112, 100, 101, 108, 1070, 011-1078, 1098; verify locally), a guide to your phone's panic shortcut, and curated first aid all work offline.
- **Pages never go blank.** When the network drops, a shared card stays on screen as it was, stamped "Offline: not re-checked" with the time it was last verified. It keeps checking in the background and updates as soon as a check succeeds. (Polling pauses only while the tab is hidden.)
- **Saved cards** still open, greyed out with "Last verified HH:MM · Can't re-check offline".
- **Notify my contacts** sends a short SMS with your GPS. Contacts are stored on the phone only and never sent to the server.
- Reports made offline are saved on the device and sent when the connection returns.

**SARTHI-112 Mesh (Android):**

- It relays cards between nearby phones over Bluetooth Low Energy, with no internet, no SIM data and no sign-in.
- The app is designed to verify signed cards (ECDSA P-256, format in [`docs/mesh-interop.md`](docs/mesh-interop.md)) and drop forged or expired ones. The web server does not sign cards yet.
- It is honest about its limits: the card shows "revocation can't be checked offline" and checks the live status again once the phone is back online.

> SARTHI-112 Mesh is built on protestchat, an open-source BLE mesh messenger (MIT licence), extended during this hackathon to relay and verify SARTHI-112 cards. **Experimental · unaudited · debug-signed build.**

---

## Cost & hosting

The whole project costs **Rs 0** and needs no credit card.

| Need | What we use |
|---|---|
| AI | Gemini Developer API, free tier |
| Hosting | Render free web service (Docker), Singapore or Virginia |
| Database | SQLite (Python standard library); demo data re-seeded at every start |
| Code, CI, APK builds | Public GitHub repository + GitHub Actions |
| Android distribution | GitHub Release with a SHA-256 checksum and a build attestation |

**Why not Google Cloud Run?** The original plan was Cloud Run with Firestore. Cloud Billing signup is blocked for this account (error `OR_BACR2_59`, a known issue), and a Railway trial ran out. The Dockerfile is portable: it reads `$PORT`, runs as a non-root user and keeps its state in one SQLite file. With billing available, this deploys the same image to Cloud Run:

```bash
gcloud run deploy sarthi-112 --source . --region asia-south1 --allow-unauthenticated \
  --set-env-vars DB_PATH=/tmp/sarthi.db
```

**Free-tier guards:** minimal thinking (the `thinking_level` setting on Gemini 3.x; a thinking budget of 0 if a 2.x model is configured); one retry on the fallback model; a 10-minute cache; per-client and per-minute limits; a daily cap that switches the sample buttons to recorded answers (labelled as samples) at 90% and fails closed at 100%. **Render free limits:** the service sleeps when idle and wakes on the next request (a cold start takes about 30–60 seconds), and there's no persistent disk, so share links reset when the app restarts.

---

## Demo (3 minutes)

1. **Home:** Call 112 in the header on every screen; the Live Bulletin with status stamps.
2. **Watch an instruction get revoked:** the self-running demo. A card goes VERIFIED, then SUPERSEDED (with its replacement) at 12 s, then an unverified "all clear" arrives at 24 s and is blocked as CONFLICT. Open the QR on a second phone and both update together.
3. **Check a forward:** a sample Hinglish flood message is verified against a SIMULATED official alert. Then a fake "lockdown lifted" forward gets the strongest warning.
4. **Witness:** a sample road-crash report plus a photo. The people count conflicts, so the app asks one question, then reads the operator script aloud in Hindi.
5. **Network off:** airplane mode on. The page stays as it was and offline help is one tap away.
6. **Android Mesh:** phone A broadcasts a card; phone B, in airplane mode, receives it over Bluetooth. (The app is designed to verify signed cards; the web server does not sign cards yet.)

The demo authority and every demo bulletin are **SIMULATED**. An authority can reset the demo data from the token-protected console: every console API call needs the bearer token (constant-time check), 5 failed attempts per IP in 15 minutes lock that IP out, and the console is marked noindex and kept out of all citizen pages.

## Run locally

```bash
# backend (Python 3.12)
cd backend
uv venv --python 3.12 .venv && uv pip install -r requirements-dev.txt
cp ../.env.example .env   # fill in GEMINI_API_KEY, CARD_HMAC_KEY, CONSOLE_ADMIN_TOKEN; DB_PATH=./sarthi.db
.venv/bin/uvicorn app.main:app --port 8080 --reload

# frontend
cd frontend && npm ci && npm run dev    # proxies /api to :8080
```

| Variable | Required | Meaning |
|---|---|---|
| `GEMINI_API_KEY` | yes | Gemini Developer API key |
| `CARD_HMAC_KEY` | yes | 32+ characters; signs state tokens |
| `CONSOLE_ADMIN_TOKEN` | yes | 16+ characters; bearer token for the simulated authority console |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | no | Model names (defaults in `config.py`) |
| `GEMINI_DAILY_CALL_CAP` | no | Daily AI call cap (default 400) |
| `DEMO_FIXTURES` | no | `1` makes the sample buttons always use recorded answers |
| `DB_PATH` | no | Path of the SQLite file |
| `ANDROID_APK_URL`, `ANDROID_APK_SHA256` | no | Show the Mesh download block when both are valid. They never block startup |

## Test

```bash
cd backend && ruff check . && ruff format --check . && mypy app && pytest --cov=app
cd frontend && npm run lint && npm run typecheck && npx vitest --run && npm run build && npm run size
bash scripts/smoke_test.sh https://sarthi-112.onrender.com
```

The 30-case Check-mode benchmark and how to run it are described in [`BENCHMARK.md`](BENCHMARK.md).

## Safety limits

- SARTHI-112 **does not dispatch help** and is not a substitute for calling 112.
- First aid is **curated, never generated**, based on Indian Red Cross Society and WHO basic emergency care principles. Always follow the 112 operator.
- It is not a medical device.
- The alert registry is a **SIMULATED demo**, modelled on the CAP 1.2 format used by NDMA SACHET. It is not live official data.
- **No alert does not mean safe.**

## Privacy

Photos and voice are processed once, in memory, and never stored. Cards expire after 24 hours and are purged. Logs contain no text, images or coordinates. Emergency contacts, saved cards and offline drafts stay in the browser on the user's phone. On the Gemini free tier, Google may use what is sent to improve its products, so the demo uses SIMULATED data and users are asked not to submit sensitive personal information.

## Credits

- [shadcn/ui](https://ui.shadcn.com) patterns (MIT), [lucide-react](https://lucide.dev) (ISC), [qrcode.react](https://github.com/zpao/qrcode.react) (ISC), [exifr](https://github.com/MikeKovarik/exifr) (MIT)
- UI components and effects adapted from [React Bits](https://reactbits.dev) and [21st.dev](https://21st.dev), where used; see the source headers in `frontend/src/components/ui/`
- Fonts via Fontsource: Instrument Serif, IBM Plex Sans, IBM Plex Mono, Noto Sans Devanagari, Noto Sans Gurmukhi (SIL OFL 1.1)
- Android companion built on protestchat (MIT)
- Licence: [MIT](LICENSE)

# SARTHI-112 handoff

Written 10 Dec 2026, 02:25 IST, for a fresh working session. The hard stop is **03:45 IST**.

## Current state

- **Live URL:** https://sarthi-112.onrender.com (Render free tier, auto-deploys `main`).
- **Repo:** https://github.com/shubh4m03/SARTHI-112
- **Last pushed commits:**
  - `2d9e43e feat(ui): Live Bulletin redesign ported from the design reference` (phase 1)
  - `4ae9384 fix(mesh): never block startup on bad APK env`
  - `b63e3a1 fix(gemini): send bound-free schemas so Gemini 3.x serves Witness`
  - `5d5a48b fix(gemini): switch to available Gemini 3.x Flash-Lite models`
- **Live smoke test after phase 1:** 02:31 IST, `scripts/smoke_test.sh`: 17 PASS, 0 FAIL, 0 WARN. Live Check used `gemini-3.1-flash-lite` (1245 ms); CI green on `2d9e43e`. The no-JS `/offline` page serves the Mesh block.
- **Gemini:** `gemini-3.1-flash-lite` (primary), `gemini-3.5-flash-lite` (fallback), API version `v1beta`. The 2.5 models return 404 for this key. Gemini 3.x rejects JSON schemas with nested value bounds, so `gemini_schema()` in `backend/app/gemini/structured.py` strips them; Pydantic still validates every answer.
- **Test counts at the phase 1 push:** backend 485 passed; frontend 358 passed (20 files); initial JS 148.6 kB gzip (budget 170 kB).

### Done

- Phase 0: no-JS static shell (`frontend/index.html`, `frontend/offline.html`, `public/shell.css`), robots, sitemap, OG image. SUBMISSION 1 READY was reported.
- Gemini hotfixes: `v1beta`, available models, bound-free schemas. `scripts/model_smoke.py` probes the real Witness and Check schemas on both models.
- Android APK link: `GET /api/app-config`; the Mesh block on Home, `/offline` (React and no-JS) and card pages, shown only when the APK is configured.
- Phase 1: the "Live Bulletin" redesign from `design/home-reference.html`. See `docs/design.md`, `docs/screenshots/` (24 PNGs) and `frontend/scripts/screenshots.mjs` (dev only, not in CI).

### Environment variables on Render

Set in the Render dashboard (never in the repo):

| Variable | State |
|---|---|
| `GEMINI_API_KEY` | set |
| `CARD_HMAC_KEY` | set |
| `CONSOLE_ADMIN_TOKEN` | set |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.5-flash-lite` |
| `ANDROID_APK_URL` | set: `https://github.com/shubh4m03/protestchat/releases/download/v0.1.0-sarthi/sarthi-112-mesh-v0.1.0.apk` |
| `ANDROID_APK_SHA256` | set: `d0f8d84aff8408b4082d7ed0efa48f219ecbd045ae76973c53ebf15d1f3cb43a` |

`DB_PATH`, `GEMINI_DAILY_CALL_CAP` and `DEMO_FIXTURES` have code defaults; check the dashboard before relying on them.

### In progress at handoff

- **Phase 2 workflow** (headlines + moderation), started 02:21 in the main working tree. It edits backend and frontend files but does not commit. When it finishes:
  1. Run all gates.
  2. Commit with a conventional message.
  3. Push.
  4. Check CI and the live `/api/headlines`.

  If the session that started it is gone, inspect `git status` and the gates before committing anything it left behind.

### Open items

- **Phase 1 compare round 1:** 11 differences found, 2 major.
  - The invisible Mesh heading is fixed.
  - The positioning strap ("Information goes stale. Actions shouldn't.") above the grid is a deliberate deviation from the reference, kept because the spec requires it as the Home headline.
  - The other 9 minor differences go to polish.
- **Interaction layer from the updated reference:**
  - Not yet built: Spotlight, StarBorder, BlurText, DecryptedText on card IDs, CountUp on the validity countdown, TiltedCard, stamp slam.
  - The status toast is part of phase 2.
  - StarBorder and BlurText use a conic gradient and blur. These are explicit, user-approved exceptions to the kill list, for those two components only.
- **`design/screens-reference.html`:** referenced by the user but not in the repo.
- **Safety and accessibility review:** moved to polish.
- **Deferred items:**
  - The `setpriv` privilege drop in the Docker entrypoint, with a UID check in CI.
  - Stretch: signed compact payload plus `/verify` (needs `protestchat/docs/sarthi-card-format.md`), tamper-evident history.

## Queued requests (not started)

- **Home layout fix (15 min; push as soon as phase 2 lands, because phase 2 edits Home):** the left column ends early and leaves an empty gap.
  1. **Sidebar:** keep Act now, Mesh mode and Emergency numbers in it. Make it sticky on desktop (at least 1024px wide): `position: sticky; top: 16px; max-height: calc(100vh - 32px); overflow: auto`.
  2. **Example Action card:** move it out of the sidebar.
  3. **New left-column sections below the four stories:**
     - "04 How a living card works": the example ticket beside 3 numbered steps (verified, updated, revoked) and a "Watch an instruction get revoked" button.
     - "05 Earlier today": a compact ruled list of expired or superseded headlines with stamps, from `/api/headlines` `earlier[]`, with SIMULATED seed data until data exists.
     - "06 Report or check": two wide ink-bordered buttons (Witness, Check).
  4. **Column heights:** both columns end at about the same height at 1440×900.
  5. **Mobile order (single column):** lead, stories, Act now, Mesh, how-it-works, numbers, earlier today.
  6. **Finish:** screenshot 1440 and 390, compare, push. No other changes.
- **Offline-first (20 min, part of polish): "never blank, never refresh when offline".**
  - **Service worker, navigations:** network-first with a 3 s timeout, then the cached page, then `/offline` as the last resort.
  - **Service worker, precache:** the app shell, `/offline`, fonts, and the first-aid and numbers JSON.
  - **API GETs** (`/api/headlines`, `/api/cards/{id}`, `/api/app-config`, `/api/bulletins`): stale-while-revalidate when online; when offline, serve the cache and never an error. Store each response with `fetchedAt`.
  - **Client:**
    - On fetch failure or `navigator.onLine === false`, keep the current state; never clear lists or cards on error.
    - Pause all polling.
    - Show a top banner "Offline · showing data from HH:MM · statuses can't be re-checked" (polite live region) with a link to Offline help.
    - Resume polling on the `online` event.
  - **IndexedDB (no new dependency):** persist the last-good headlines, viewed cards and the last analysis result, so a reload while offline still shows them, greyed, with the last-verified time (existing overlay).
  - **Witness and Check offline:** keep typed text as a localStorage draft and show "You're offline: we'll analyse when you're back, or use Offline help / SMS now" plus Call 112. Never lose input.
  - **Header:** the "Offline help" link is always visible.
  - **Tests:**
    - an offline fetch keeps state;
    - polling pauses and resumes;
    - the banner shows;
    - a reload while offline renders the cached headlines;
    - the draft survives a reload.

## Remaining plan (IST)

| Time | Work |
|---|---|
| 02:30–03:00 | Headlines feed: public `GET /api/headlines` (approved only, ETag/304, SIMULATED seed items) and console approve/reject. Edit-title is cut. |
| 03:00–03:15 | Self-running revocation demo: isolated demo session; ALERT at t+0, UPDATE at t+12 s, an unverified RELAXING "all clear" forward at t+24 s giving CONFLICT; messages stored with a future `effective_at` (no background loop); narration timeline; QR. Skip the demo headline flip to SUPERSEDED if tight. |
| 03:15–03:25 | Camera: `<input type="file" accept="image/*" capture="environment">` plus "Choose from gallery". Voice: MediaRecorder mimeType fallback (`audio/webm;codecs=opus`, then `audio/mp4`, then `audio/ogg`) only. |
| 03:25–03:45 | Polish: offline-first (above), axe, security headers, CI green, README evaluation-criteria table, deploy, live smoke test, final report. |

Push at green checkpoints only: `main` auto-deploys. Run `date` and post a status line at each phase boundary.

### Cut order if late

1. Voice extras
2. Camera dialog (`getUserMedia`); keep the capture input
3. Demo headline flip to SUPERSEDED
4. Moderation edit-title (already cut)

## Non-negotiables

- **Call 112 on every screen:** solid `#B42318` with white text, a plain `tel:112` link, never animated, never disabled, and working without JavaScript.
- **No sign-in, ever, for citizens:** no accounts, login, OTP, OAuth, CAPTCHA or identity cookies. The only credential is `CONSOLE_ADMIN_TOKEN` for the SIMULATED authority console.
- **Gemini only extracts; rules decide.** Gemini never writes headlines or decides an action.
- **Asymmetric risk policy:** a message that relaxes a safety order needs stronger proof than one that raises caution. Unverified "all clear" messages get the strongest warning.
- **SIMULATED labels:** every demo authority, seed headline and demo card is visibly marked SIMULATED.
- **Attribution sentence**, verbatim, naming no individual: "SARTHI-112 Mesh is built on protestchat, an open-source BLE mesh messenger (MIT licence), extended during this hackathon to relay and verify SARTHI-112 cards." Keep the pre-hackathon disclosure. Leave the fork's upstream LICENSE untouched.
- **Never block startup on optional env:** a bad or half-set optional variable (for example `ANDROID_APK_*`) logs one warning and hides the feature; the site stays up. Only the required secrets fail fast.
- **Privacy:** no secrets in the repo (gitleaks in CI). Never log text, transcripts, images, coordinates, prompts or contacts.
- **Zero cost:** no Google Cloud services, no keep-alive pingers.
- **Quality:** CI green; tests for everything new.

## Working notes

- Backend gates: `cd backend && .venv/Scripts/ruff check . && .venv/Scripts/ruff format --check . && .venv/Scripts/mypy app && .venv/Scripts/python -m pytest -q`.
- Frontend gates, from PowerShell with the uppercase path `C:\Users\...\sarthi-112\frontend`: `npm run lint`, `npm run typecheck`, `npx vitest run`, `npm run build`, `npm run size`.
- Live smoke test: `bash scripts/smoke_test.sh https://sarthi-112.onrender.com`.
- Local Gemini probe (spends 6 free-tier calls): from `backend/`, `.venv/Scripts/python ../scripts/model_smoke.py`.
- A stale empty folder `../sarthi-verify` may remain after a worktree removal hit "Permission denied". It is safe to delete once no process holds it.

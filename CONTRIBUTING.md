# Contributing to SARTHI-112

Thanks for helping. This page covers the layout, the checks every change must pass, and the rules the project does not bend.

## Structure

| Path | What lives there |
|---|---|
| `backend/app/domain/` | Alert chains, `derive_status`, cards, seed data, the `SIMULATED` label helper |
| `backend/app/gemini/` | Gemini client, structured extraction, free-tier guards (Gemini only extracts) |
| `backend/app/verify/`, `backend/app/rules/` | Evidence checks and the rules that decide verdicts |
| `backend/app/repo/` | Storage: in-memory and SQLite repositories behind one interface |
| `backend/app/routers/` | FastAPI endpoints (cards, check, witness, headlines, demo, console, app config) |
| `backend/app/services/` | Flows that combine the above (for example the revocation demo) |
| `backend/tests/` | pytest suite |
| `frontend/src/pages/` | One component per route; routes are declared in `frontend/src/routes.tsx` |
| `frontend/src/components/` | `bulletin/` (Live Bulletin design system), `card/`, `home/`, `console/`, `offline/`, `witness/`, `ui/` |
| `frontend/src/lib/` | API client, hooks, i18n (EN/HI/PA), feature flags |
| `frontend/src/test/` | vitest + Testing Library + axe tests |
| `scripts/` | Smoke test, model smoke check, Docker entrypoint |
| `docs/` | Architecture, design system, decisions, mesh card format, screenshots |

See [`docs/architecture.md`](docs/architecture.md) for the module map and data flow.

## Checks (CI runs all of them)

Run them all at once with `make check` from the repo root, or `npm run check` in `frontend/` for the frontend half. Or run them one by one:

Backend, from `backend/`:

```bash
ruff check .
ruff format --check .
mypy app
pytest --cov=app --cov-fail-under=80
```

Frontend, from `frontend/`:

```bash
npm run lint        # oxlint, warnings fail the build
npm run typecheck
npm test -- --run
npm run build
npm run size        # initial JS budget: 170 kB gzip
```

CI also runs gitleaks, shellcheck on `scripts/`, and a Docker build with a container smoke test.

## Rules

- **Call 112** is visible on every citizen screen, works without JavaScript and is never animated.
- **No sign-in for citizens**: no accounts, OTP, OAuth or identity cookies. The authority console token is the only credential.
- **Gemini only extracts.** Rules decide verdicts. An unverified message that relaxes safety gets the strongest warning.
- **Demo data is SIMULATED**: every seed or demo authority, bulletin, headline and card says so.
- **No secrets in the repo.** Configuration comes from environment variables; `.env.example` holds placeholders only.
- **Never log** user text, transcripts, images, coordinates, prompts or contacts.
- Optional environment variables must never block startup.
- Every new behaviour comes with tests. Commit only when all checks pass.

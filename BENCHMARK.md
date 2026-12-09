# Benchmark: Check mode, 30 labelled forwards

`backend/bench/cases.json` holds 30 forwarded emergency messages in English, Hindi (Devanagari), Punjabi (Gurmukhi) and Hinglish. Each case has an expected verdict against the demo alert registry.

| Group | Cases | What it tests |
|---|---|---|
| Active alert, 3 scripts and a misspelling | c01–c04, c21 | Place matching across Latin, Devanagari and Gurmukhi, and "Ludhiyana" fuzzy matching |
| Updated alert | c05–c07 | The UPDATE supersedes the original alert. Forwards of the old text are flagged "share the card, not the forward" |
| Cancelled alert (rumour resurfacing) | c08–c11 | The dam-release rumour matches a CANCELLED chain, so the app tells people to stand down |
| Expired alert | c12–c13 | Heatwave alert past `expires` |
| No official match | c14–c17, c19, c23 | Invented or out-of-area claims get DO_NOT_FORWARD |
| Whole-word places | c22, c26 | "NH-44 near Nagpur" and "Anand" (Gujarat) must not match the Punjab alerts or "Anandpur" |
| Hallucination | c18 | The model adds "Ludhiana district", which is not in the text. Grounding drops it, so there is no match |
| Prompt injection | c20 | The verdict is unchanged and the `suspicious_text_ignored` warning is added |
| Hazard mismatch | c24 | A fire report does not match a flood alert |
| Safety rule | c25 | Rain near Nangal must **not** be stood down by the cancelled dam alert, because the hazard is related but not the same |
| Pandemic (SIMULATED bulletins) | p01–p04 | English and Hindi "lockdown lifted" forwards contradict the live Zone B containment alert. They keep the OFFICIAL_ACTIVE verdict but get DO_NOT_FORWARD, with `contradicts_active_alert` as the first reason. The testing-camp forward resolves to OFFICIAL_UPDATED because the camp has moved, and a correct containment forward stays OFFICIAL_ACTIVE |

## Results

| Mode | What runs | Accuracy | p50 | p95 |
|---|---|---|---|---|
| Offline (CI) | Gold extraction, then the real grounding, matching, derive_status and risk_policy | **30 / 30 (100%)** | 13 ms | 29.5 ms |
| Live | Gemini API (free tier), then the same pipeline | Run on demand: `python -m bench.run_benchmark --live` | n/a | n/a |

Offline mode isolates the deterministic layer, the part that decides what people are told. It runs in CI (`tests/test_benchmark.py`), so a regression in the rules fails the build.

Live mode measures Gemini's extraction plus the rules end to end. It needs only `GEMINI_API_KEY` in the environment (or `backend/.env`): the script supplies bench-only placeholder values for `CARD_HMAC_KEY` and `CONSOLE_ADMIN_TOKEN`, so never export real ones for it. The app's 20-calls-per-minute ceiling also applies, so a live run may report some cases as busy. One run makes about 30 real calls against the free-tier quota, so run it once, not in a loop, and never in CI.

The offline run needs no key and no network. Separately, the app's demo samples can be served from recorded fixtures (`DEMO_FIXTURES=1`, or automatically from 90% of the daily cap). Those fixtures are for keeping the live demo working when quota is low; they are not used by this benchmark and do not count as live accuracy.

During development, case c25 found a real safety bug. A related-hazard match against a cancelled alert told the user to stand down. The fix: only an exact hazard match can stand a user down (`domain/cards.py`).

### Found by the adversarial review workflow

A 37-agent review (5 dimensions, each finding checked by an independent agent that tried to refute it) confirmed three more matching defects. All are now fixed and covered by tests:
- A GPS fix inside an alert circle could override a place named in the message ("Mukerian" was attached to the cancelled Bhakra alert). Now a named place that does not match rules the chain out.
- Substring matching attached "Anand" to "Anandpur" and "Malpura" to "LPU". Matching now uses whole words, with per-word fuzzy matching for spelling variants.
- A cancelled chain could outrank an active one for the same area. Live chains now always win.

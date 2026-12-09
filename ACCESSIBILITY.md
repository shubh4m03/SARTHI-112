# Accessibility

SARTHI-112 is used by people under stress, on cheap phones, outdoors, sometimes unable to speak. The target is WCAG 2.2 AA, with zero axe violations.

## What is in place

| Area | Implementation |
|---|---|
| Emergency action | **Call 112** is a real `tel:112` link in the sticky header on every route, including loading, error, 404 and lazy-loading fallbacks. It is ≥ 56 px tall, high contrast (white on `#b3261e`, 6.4:1), never animated, disabled or delayed. The Witness result repeats it in the page. |
| Structure | Skip link to `#main`, `header` / `main` / `footer` landmarks, one `h1` per page, ordered headings. |
| Forms | Every input has a visible `<label>`. Character counters are linked with `aria-describedby`. Location permission is explained before it is requested. |
| Status | Progress steps (Understanding → Checking → Preparing) use `aria-live="polite"`, never a spinner alone. A verdict change on a shared card is announced: **assertive** only when it becomes CANCELLED, polite otherwise. Conflict and suspicious-text warnings use `role="alert"`. |
| Offline | When a shared card cannot be re-checked, an always-mounted polite live region (`<output aria-live="polite">`) announces "Last verified HH:MM · Can't re-check offline", so screen-reader users hear it when the connection drops, not only when the page loads. The verdict, actions and badges are greyed with a `grayscale` filter rather than opacity, so text contrast stays at AA, and a "Can't re-check offline" badge (⊘ with a dashed border) says it in text as well as colour. Call 112 is unchanged in every offline state. |
| Offline help page | `/offline` puts Call 112 first, then the notify-contacts and SMS links. First aid uses native `<details>`/`<summary>` so it works with keyboard and screen readers without custom code. In the contacts form, an invalid phone or a missing name shows an inline error tied to the field with `aria-describedby` and `aria-invalid`, and focus moves to that field. "Clear all" asks for confirmation inline, not with a browser dialog. |
| Focus | Visible 3 px focus ring (`:focus-visible`). After analysis, focus moves to the result heading. When a clarifying question appears, focus moves to it. The evidence panel receives focus when it opens. |
| No colour-only information | Status badges use icon + text + colour (✓ Verified, ◎ Corroborated, 👤 You confirmed, ? Unconfirmed, ⚠ Conflict, — Missing). Priority chips and verdict stamps also carry text. Tests assert the badge text. |
| Targets | Buttons and links have `min-h-12` (48 px) or larger. Clarify answers are large full-width buttons. |
| Contrast | Tokens in `frontend/src/index.css` meet AA in light and dark themes. A dark-mode toggle is in the header. |
| Text size | A header toggle sets 125% root font size and persists it. "Speak for me" shows the operator script in large text with a *Play on speaker* button for people who cannot talk. |
| Language | UI in English, हिंदी and ਪੰਜਾਬੀ. `<html lang>` follows the switcher. Mixed-language blocks (scripts, backend reasons, options) carry their own `lang`. Self-hosted Noto Sans Devanagari and Gurmukhi fonts render correctly offline. |
| Images | Photo evidence boxes are an SVG overlay. Each `<rect>` has a `<title>` saying what it supports. Decorative icons are `aria-hidden`. |
| Motion | No animation on Call 112, alerts, conflicts or the script. Everything respects `prefers-reduced-motion` (global CSS override). |
| Small screens | Layout works at 320 px width; the header wraps. |
| Keyboard | All actions are native buttons and links. There are no custom key handlers and no keyboard traps. |

## How it is tested

- `vitest-axe` runs axe on Home, Check, the shared card (active, cancelled, witness, 404), Console, the Witness report and the Witness result. It also runs on the offline states: `/offline` both empty and with saved contacts and cards, a shared card shown offline, and the offline Witness guidance. All have zero violations (`frontend/src/test/*.test.tsx`).
- Tests also assert that Call 112 renders on every page and state, that badges contain text, and that clarify buttons work.
- Manual checks: keyboard-only run, screen reader (TalkBack/NVDA) announcement of the revocation, 320 px viewport, 125% text.

## Known limits

- Read-aloud uses the phone's built-in voices. If a phone has no Hindi or Punjabi voice, the app says so. It does not fall back to server-side text-to-speech (cut for time; see `docs/decisions.md`).
- Backend reason sentences are in English (marked `lang="en"`). Labels, verdicts, actions and scripts are translated.

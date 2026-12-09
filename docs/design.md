# Design

## Live Bulletin design system

`design/home-reference.html` is the visual source of truth. The app ports its tokens, type scale, spacing, borders and components as they are; when the app and the reference disagree, the reference wins. The system reads like a printed emergency bulletin: warm paper, ink rules, a serif masthead, mono datelines and rubber stamps for status.

### Non-negotiables

- Call 112 appears on every screen. It is a plain `tel:112` link, solid `#B42318` with white text in both themes. It is never animated, never disabled and never depends on JavaScript. On wide screens it sits at the right of the util bar; under 900px it moves to the sticky bottom bar (56px tall, `flex: 1.4`, next to Report).
- Status is never shown by colour alone. Every stamp, ticker tag and check key carries its words, and stamps also carry an SVG glyph.
- No sign-in, anywhere.
- Gemini only extracts. Deterministic code verifies and decides.
- The public site never shows a made-up event as real. Every seed headline in `src/data/seedHeadlines.ts` carries a visible "simulated" marker (for example "Demo DDMA · Simulated authority" or "Example, simulated"), and `src/test/bulletin.test.tsx` fails if one loses it.
- The no-JavaScript shell (`index.html`, `offline.html`, `public/shell.css`) follows the same look: util bar, masthead, Act-now panels, numbers table, principle strip and the phone bottom bar. The raw HTML of `/` keeps the h1 "Information goes stale. Actions shouldn't."

### Tokens

All tokens live in the `@theme` block of `src/index.css`, with a `.dark` override. `src/components/bulletin/tokens.ts` mirrors them, and `src/test/contrast.test.ts` checks that the copies match and that every text pair passes WCAG AA in both themes.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `paper` | `#F3F0E8` | `#0F1114` | page background |
| `surface` | `#FBFAF6` | `#171A1F` | panels, stories, stamps |
| `ink` | `#14161A` | `#ECE8DF` | text, 2px panel borders, rules |
| `muted` | `#4A4F57` | `#A3A8B0` | secondary text, mono lines |
| `body` | `#2E3238` | `#CFD2D6` | story and panel body copy |
| `rule` | `#D9D4C7` | `#2A2F36` | 1px rules and the resting offset shadow, never text |
| `inv-muted`, `inv-faint`, `inv-rule` | `#BDB8AC`, `#A3A8B0`, `#33373D` | `#4A4F57`, `#5B6470`, `#C9C4B8` | text and rules on ink panels (primary Act-now link, principle strip) |
| `mesh`, `mesh-rule` | `#E8EEF3`, `#C9D3DC` | `#152029`, `#2B3B49` | the Mesh mode panel |
| `st-verified` | `#0F7B4B` | `#4CC38A` | verified |
| `st-corroborated` | `#2F6F9F` | `#7FB2DB` | corroborated, the mesh accent |
| `st-unconfirmed` | `#946000` | `#E0A43A` | unconfirmed, needs review |
| `st-conflict` | `#B54708` | `#F08A4B` | conflict |
| `st-revoked` | `#B42318` | `#F47C70` | revoked, expired, superseded |
| `st-neutral` | `#5B6470` | `#A3A8B0` | offline, missing |
| `sos` | `#B42318` | same | Call 112 only |

The reference's unconfirmed amber `#9A6400` measures 4.39:1 on paper, so the app uses `#946000` (4.69:1), which looks the same. Legacy aliases (`ink-soft`, `paper-deep`, `line` and others) map onto these tokens for pages that have not been restyled yet.

### Type

Fonts are self-hosted through `@fontsource` (Latin subsets only, CSP `font-src 'self'`): Instrument Serif 400 and 400 italic, IBM Plex Sans 400, 500 and 600, and IBM Plex Mono 400 and 500. Noto Sans Devanagari and Gurmukhi load only when Hindi or Punjabi is picked.

| Utility | Size | Line height | Tracking | Use |
| --- | --- | --- | --- | --- |
| `text-mast` | clamp(3rem, 9vw, 7.5rem) | 0.9 | -0.02em | masthead title |
| `text-lead` | clamp(2.2rem, 4.6vw, 3.9rem) | 1.02 | -0.015em | lead headline, page h1 |
| `text-story` | 1.75rem | 1.08 | | secondary story headline |
| `text-mesh` | 1.7rem | 1.05 | | mesh heading |
| `text-act` | 1.6rem | 1.05 | | Act-now link title |
| `text-card` | 1.5rem | 1.1 | | ticket title, principle values |
| `text-dek` | 18px | 1.5 | | standfirst |
| `label-caps` | 11px mono 500 | 1.4 | 0.16em | section labels |

Mono is used for datelines, edition lines, source lines, status tags and IDs, always uppercase with 0.04em to 0.22em tracking as in the reference. Body copy is IBM Plex Sans at 14 to 16px.

### Shape and layout

- Corners are 2px everywhere. Every `rounded-*` step resolves to 2px; the red live dot is the only circle.
- Panels use a 2px ink border. Stories use 1.5px. The lead has a 10px status-coloured left stripe and stories and cards have an 8px one (`statusStripe(status)`).
- The page column is 1240px with 24px gutters. Wide screens use a 12-column grid with a 32px gap: the main column spans 8 and the side column 4. At 900px and below (`max-desk:`), everything is one column. The `desk:` breakpoint is 901px.
- There are no soft shadows. Tailwind's shadow, blur and drop-shadow scales are removed in `@theme`. The only shadows are hard 4px offsets: `shadow-offset` (rule colour, resting Act-now link), the ink offset on hover, and `shadow-offset-corr` on the mesh panel.

### Components (`src/components/bulletin`)

- `UtilBar`: the 40px mono bar with the primary nav (Bulletin, Witness, Check a message, Offline help), the language switch (EN · हिं · ਪੰ), large-text and dark-mode toggles, and Call 112. Under 900px only the Offline link stays in the nav.
- `Masthead`: `variant="full"` on Home (centred kicker, serif title, edition line, 3px double rule) and `variant="compact"` on every other page (one line: smaller title with the edition line beside it). The title is a link, never a heading, because each page owns its one h1.
- `EditionLine`: red live dot, "LIVE", the IST date and time (updated on each minute), "EDITION 0344" and "EVERY STATUS RE-VERIFIED ON VIEW". Without a headline count, the edition is the day of the year in IST.
- `Ticker`: the ink "VERIFIED" label, status-coloured mono tags and headlines that scroll once every 48 s. It pauses on hover and focus and has a visible Pause/Play button. Under reduced motion it is a static line. It renders nothing without items.
- `Stamp`: mono uppercase words and an SVG glyph in the status colour, in a 1.5px frame on surface, rotated -2deg (size `lg`: 15px, 2px frame, -6deg). The glyph draws once; revoked, expired, superseded, conflict, review and offline stamps never animate.
- `LeadStory` and `Story`: the reference lead and secondary stories. A superseded story strikes its headline and shows "Replaced by ...".
- `ActLink`: an Act-now link. `primary` inverts it to ink.
- `MeshBlock` and `MeshLine`: Mesh mode, described below.
- `Ticket`: the action card with a perforated edge, ID row, checks list and validity bar.
- `NumbersTable`: every number in `src/data/offline_numbers.json` as a `tel:` link, under a double top rule.
- `PrincipleStrip`: the four-part ink band ("I · Gemini understands the chaos" through "IV · Humans act. Status stays live."). The shell renders it on every page.
- `SectionLabel`: "01 LEAD · OFFICIAL" style numbered labels.
- `Call112`, `PaperTexture`, `StepList`, `Footnotes` and `Icon` complete the set.

`Layout` gives Home (`/`) the full masthead and the seed ticker. Every other route gets the compact masthead and no ticker. The page content sits in `<main>` inside the 1240px column with 20px of top padding (32px on wide screens), and pages build their own 8/4 grid inside it.

### Mesh mode

The Mesh mode block appears only when the backend reports a configured Android app: `GET /api/app-config` returns `{"android_apk": {"url": ..., "sha256": ...}}`, or `null` when `ANDROID_APK_URL` or `ANDROID_APK_SHA256` is unset. `useAppConfig()` makes that request once per page load. A malformed URL, a hash that is not 64 hex characters, or a failed request all hide the block, so there is never a dead download link.

- `MeshBlock` goes in Home's Act-now column, between the action links and the ticket, and on `/offline`. It shows the light-blue panel, three steps that are true today (no claim of signature checks), the download link (`rel="noopener"`), "Android only · Experimental · unaudited", the full SHA-256 and the attribution: "SARTHI-112 Mesh is built on protestchat, an open-source BLE mesh messenger (MIT licence), extended during this hackathon to relay and verify SARTHI-112 cards."
- `MeshLine` is the compact version for card pages.
- The static `offline.html` holds a `<!--MESH_BLOCK-->` marker. The backend replaces it with the same content (`backend/app/mesh.py`), and `public/shell.css` styles it.

### Primitives (`src/components/ui`)

- `Button`: variants primary, outline, ghost and danger; sizes sm, md and lg. `danger` is not Call 112: always use `<Call112 />` for that.
- `Input`, `Textarea` and `Label`: large form fields with 2px corners.
- `VoiceInput`: the record control for Witness. It is controlled, so the page owns the recorder.
- `FileUpload`: the drag-and-drop zone for Check. The native file input stays keyboard reachable.
- `CountUp`, `DecryptedText` and `AnimatedList`: motion helpers. See the motion rules below.

### Motion rules

- Animate `transform` and `opacity` only. The one exception is the SVG stroke-draw on stamp glyphs.
- Every sequence ends within 2.5 s. The ticker is the one continuous motion, and it can be paused.
- The Act-now hover lift (`translate(-2px, -2px)` onto an ink offset, 0.15 s) is the only hover motion.
- Under `prefers-reduced-motion` the final state shows at once. Use `useReducedMotion()` from `src/lib/motion.ts` and skip the animation classes entirely.
- Nothing animates on Call 112, the live dot, alerts, conflicts or operator-script text.

### Kill list

Do not use any of these:

- gradients of any kind (the ticket's perforation is a radial-gradient used as a mask, the one exception)
- blur or glass panels, including `backdrop-blur`
- soft or coloured drop shadows (only the hard 4px offsets above)
- corners rounder than 2px on panels, cards or buttons
- glowing orbs or gradient text
- a centred hero with a subtitle and two pill buttons
- three-column icon feature grids
- emoji or emoji-like symbols as decoration (`✓`, `⚠` and similar): use an SVG glyph plus words
- sparkle or robot icons
- "Powered by AI" badges
- stock-style illustrations
- default shadcn styling left as is
- neon colours on a dark background

`src/test/bulletin.test.tsx` scans the bulletin components for soft shadows, blur, gradients and large radii.

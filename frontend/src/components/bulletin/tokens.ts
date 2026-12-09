// Live Bulletin colour tokens (design/home-reference.html), mirrored from src/index.css. src/test/contrast.test.ts checks that the
// two stay in sync and that every text/background pair used by the design passes WCAG AA.

export const LIGHT = {
  paper: '#f3f0e8',
  surface: '#fbfaf6',
  'paper-deep': '#e9e4d8',
  ink: '#14161a',
  muted: '#4a4f57',
  body: '#2e3238',
  rule: '#d9d4c7',
  field: '#7a7468',
  'inv-muted': '#bdb8ac',
  'inv-faint': '#a3a8b0',
  'inv-rule': '#33373d',
  mesh: '#e8eef3',
  'mesh-rule': '#c9d3dc',
  'st-verified': '#0f7b4b',
  'st-corroborated': '#2f6f9f',
  'st-unconfirmed': '#946000',
  'st-conflict': '#b54708',
  'st-revoked': '#b42318',
  'st-neutral': '#5b6470',
} as const

export const DARK = {
  paper: '#0f1114',
  surface: '#171a1f',
  'paper-deep': '#1f232a',
  ink: '#ece8df',
  muted: '#a3a8b0',
  body: '#cfd2d6',
  rule: '#2a2f36',
  field: '#8a8478',
  'inv-muted': '#4a4f57',
  'inv-faint': '#5b6470',
  'inv-rule': '#c9c4b8',
  mesh: '#152029',
  'mesh-rule': '#2b3b49',
  'st-verified': '#4cc38a',
  'st-corroborated': '#7fb2db',
  'st-unconfirmed': '#e0a43a',
  'st-conflict': '#f08a4b',
  'st-revoked': '#f47c70',
  'st-neutral': '#a3a8b0',
} as const

/** Call 112: identical in both themes. */
export const SOS = { bg: '#b42318', fg: '#ffffff' } as const

export type TokenName = keyof typeof LIGHT

/** WCAG 2.x relative luminance of a #rrggbb colour. */
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio between two #rrggbb colours (1..21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

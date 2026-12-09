// Every Live Bulletin text/background pair passes WCAG AA, in light and dark, and the tokens in
// src/index.css, src/components/bulletin/tokens.ts and public/shell.css stay the same values.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { contrast, DARK, LIGHT, SOS, type TokenName } from '@/components/bulletin/tokens'

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
const shell = readFileSync(resolve(process.cwd(), 'public/shell.css'), 'utf8')

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`)
  expect(start, selector).toBeGreaterThanOrEqual(0)
  return css.slice(start, css.indexOf('\n}', start))
}

const AA = 4.5
const NON_TEXT = 3 // WCAG 1.4.11: form control borders
const TEXT: TokenName[] = ['ink', 'muted', 'st-verified', 'st-corroborated', 'st-unconfirmed', 'st-conflict', 'st-revoked', 'st-neutral']
const BACKGROUNDS: TokenName[] = ['paper', 'surface']

describe.each([
  ['light', LIGHT, '@theme'],
  ['dark', DARK, '.dark'],
] as const)('%s theme', (_name, theme, selector) => {
  it('matches the CSS custom properties in src/index.css', () => {
    const decls = block(selector)
    for (const [token, value] of Object.entries(theme)) {
      expect(decls, `--color-${token}`).toMatch(new RegExp(`--color-${token}:\\s*${value};`, 'i'))
    }
  })

  it.each(TEXT)('%s text is >= 4.5:1 on paper and surface', (fg) => {
    for (const bg of BACKGROUNDS) expect(contrast(theme[fg], theme[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(AA)
  })

  it('ink and muted text are >= 4.5:1 on paper-deep (hover and highlighted rows)', () => {
    for (const fg of ['ink', 'muted'] as const) expect(contrast(theme[fg], theme['paper-deep'])).toBeGreaterThanOrEqual(AA)
  })

  it('inverted buttons (paper on ink, paper on muted) are >= 4.5:1', () => {
    expect(contrast(theme.paper, theme.ink)).toBeGreaterThanOrEqual(AA)
    expect(contrast(theme.paper, theme.muted)).toBeGreaterThanOrEqual(AA)
  })

  it('story body copy is >= 4.5:1 on paper and surface', () => {
    for (const bg of BACKGROUNDS) expect(contrast(theme.body, theme[bg]), `body on ${bg}`).toBeGreaterThanOrEqual(AA)
  })

  it('inverted panels (primary Act-now link, principle strip) keep their secondary text >= 4.5:1 on ink', () => {
    for (const fg of ['inv-muted', 'inv-faint', 'paper'] as const) expect(contrast(theme[fg], theme.ink), `${fg} on ink`).toBeGreaterThanOrEqual(AA)
  })

  it('the mesh panel: ink, body, muted and the corroborated label are >= 4.5:1 on it; paper on the ink button too', () => {
    for (const fg of ['ink', 'body', 'muted', 'st-corroborated'] as const) {
      expect(contrast(theme[fg], theme.mesh), `${fg} on mesh`).toBeGreaterThanOrEqual(AA)
    }
  })

  it('form control borders are >= 3:1 on paper and surface', () => {
    for (const bg of BACKGROUNDS) expect(contrast(theme.field, theme[bg])).toBeGreaterThanOrEqual(NON_TEXT)
  })

  it('serif headlines (large text, ink on paper) clear 3:1 with room to spare', () => {
    expect(contrast(theme.ink, theme.paper)).toBeGreaterThanOrEqual(NON_TEXT)
  })
})

describe('Call 112', () => {
  it('is white on #B42318 at >= 4.5:1 and is not overridden in dark mode', () => {
    expect(contrast(SOS.fg, SOS.bg)).toBeGreaterThanOrEqual(AA)
    expect(block('@theme')).toMatch(/--color-sos:\s*#b42318;/i)
    expect(block('.dark')).not.toMatch(/--color-sos:/)
  })

  it('uses the same colours in the no-JS static shell', () => {
    const sos = shell.slice(shell.indexOf('.static-shell .shell-sos {'))
    expect(sos.slice(0, sos.indexOf('}'))).toMatch(/background:\s*#b42318;[\s\S]*color:\s*#ffffff;/i)
  })
})

describe('static shell palette', () => {
  it('uses only token colours, which pass AA in both schemes', () => {
    const colours = new Set((shell.match(/#[0-9a-f]{6}\b/gi) ?? []).map((c) => c.toLowerCase()))
    const known = new Set<string>([...Object.values(LIGHT), ...Object.values(DARK), SOS.bg, SOS.fg])
    for (const c of colours) expect(known.has(c), c).toBe(true)
    expect(contrast('#14161a', '#f3f0e8')).toBeGreaterThanOrEqual(AA)
    expect(contrast('#4a4f57', '#f3f0e8')).toBeGreaterThanOrEqual(AA)
    expect(contrast('#ece8df', '#0f1114')).toBeGreaterThanOrEqual(AA)
    expect(contrast('#a3a8b0', '#0f1114')).toBeGreaterThanOrEqual(AA)
  })
})

describe('rules are decoration, never text', () => {
  it('no source file sets text in the rule colour', () => {
    const offenders: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) walk(p)
        else if (/\.tsx?$/.test(name) && /\btext-(rule|line)\b/.test(readFileSync(p, 'utf8'))) offenders.push(p)
      }
    }
    walk(resolve(process.cwd(), 'src'))
    expect(offenders).toEqual([])
  })
})

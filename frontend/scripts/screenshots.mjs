// Dev-only: screenshots of the main screens for docs/screenshots. Not run in CI.
//
// Needs a running server (it builds nothing). From frontend/:
//   npx playwright install chromium        (once)
//   node scripts/screenshots.mjs [baseUrl]  (default http://127.0.0.1:8097)
//
// Env: CONSOLE_ADMIN_TOKEN — when set, the console is shot signed in to the demo desk;
//      otherwise its token view is shot.
// Output: <repo>/docs/screenshots/<page>-<width>-<theme>.png, viewport-only PNGs.
// A PNG over 300 KB is re-shot with scale 'css' (1 image px per CSS px); if still over, it is
// re-shot once more with the decorative paper grain hidden (3.5% opacity noise is what makes
// PNGs incompressible). Both fallbacks are reported per file.
import { mkdir, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8097').replace(/\/$/, '')
const TOKEN = process.env.CONSOLE_ADMIN_TOKEN ?? ''
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'screenshots')
const MAX_BYTES = 300 * 1024

const VIEWPORTS = [
  { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
]
const THEMES = ['light', 'dark']

async function createDemoCard() {
  const res = await fetch(`${BASE}/api/check`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sample_id: 'check-flood' }),
  })
  if (!res.ok) throw new Error(`POST /api/check failed: ${res.status} ${await res.text()}`)
  const body = await res.json()
  const id = body?.card?.id
  if (!id) throw new Error('POST /api/check returned no card.id')
  return id
}

async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.evaluate(() => document.fonts?.ready)
  // Let one-shot reveals (stamp draw, ID decrypt) reach their final frame (< 2.5 s by spec).
  await page.waitForTimeout(2600)
}

async function shoot(page, file) {
  await page.screenshot({ path: file, fullPage: false, animations: 'disabled', caret: 'hide' })
  let { size } = await stat(file)
  let rescaled = false
  let grainless = false
  if (size > MAX_BYTES) {
    await page.screenshot({ path: file, fullPage: false, animations: 'disabled', caret: 'hide', scale: 'css' })
    size = (await stat(file)).size
    rescaled = true
  }
  if (size > MAX_BYTES) {
    const grain = page.locator('[data-testid="paper-texture"]')
    await grain.evaluateAll((els) => els.forEach((el) => (el.style.display = 'none')))
    await page.screenshot({ path: file, fullPage: false, animations: 'disabled', caret: 'hide', scale: 'css' })
    await grain.evaluateAll((els) => els.forEach((el) => (el.style.display = '')))
    size = (await stat(file)).size
    grainless = true
  }
  return { size, rescaled, grainless }
}

async function main() {
  await mkdir(OUT, { recursive: true })
  const cardId = await createDemoCard()
  const pages = [
    { name: 'home', path: '/' },
    { name: 'witness', path: '/witness' },
    { name: 'check', path: '/check' },
    { name: 'card', path: `/c/${cardId}` },
    { name: 'console', path: '/console', console: true },
    { name: 'offline', path: '/offline' },
  ]

  const browser = await chromium.launch()
  const results = []
  try {
    for (const vp of VIEWPORTS) {
      for (const theme of THEMES) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          deviceScaleFactor: vp.deviceScaleFactor,
          isMobile: vp.isMobile,
          hasTouch: vp.hasTouch,
          colorScheme: theme,
          reducedMotion: 'no-preference',
          locale: 'en-IN',
          timezoneId: 'Asia/Kolkata',
        })
        // The app's own dark setting (Layout's persistent toggle) is read before first render.
        await context.addInitScript(
          ([dark, token]) => {
            try {
              localStorage.setItem('dark', dark)
              if (token) sessionStorage.setItem('consoleToken', token)
            } catch {
              /* storage blocked: fall back to colorScheme emulation */
            }
          },
          [theme === 'dark' ? '1' : '0', TOKEN],
        )
        const page = await context.newPage()
        for (const p of pages) {
          await page.goto(`${BASE}${p.path}`, { waitUntil: 'domcontentloaded' })
          await settle(page)
          const file = join(OUT, `${p.name}-${vp.width}-${theme}.png`)
          const r = await shoot(page, file)
          results.push({ file, ...r })
          console.log(`${file}  ${(r.size / 1024).toFixed(1)} KB${r.rescaled ? '  (scale css)' : ''}${r.grainless ? '  (grain hidden)' : ''}`)
        }
        await context.close()
      }
    }
  } finally {
    await browser.close()
  }

  const over = results.filter((r) => r.size > MAX_BYTES)
  if (over.length) {
    console.warn(`\n${over.length} file(s) still over 300 KB after both fallbacks:`)
    for (const r of over) console.warn(`  ${r.file}  ${(r.size / 1024).toFixed(1)} KB`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

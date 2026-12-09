// The static HTML shell in index.html and offline.html is what no-JS visitors and simple
// fetchers see. It must be accessible and list every emergency number we ship.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { axe } from 'vitest-axe'
import numbers from '@/data/offline_numbers.json'

function loadShell(file: string): void {
  const html = readFileSync(resolve(process.cwd(), file), 'utf8') // vitest runs from frontend/
  const doc = new DOMParser().parseFromString(html, 'text/html')
  document.documentElement.lang = doc.documentElement.lang
  document.title = doc.title
  document.body.innerHTML = doc.body.innerHTML
}

describe.each(['index.html', 'offline.html'])('static shell %s', (file) => {
  beforeEach(() => loadShell(file))

  it('has no axe violations', async () => {
    expect(await axe(document.body)).toHaveNoViolations()
  })

  it('has a working Call 112 link, one h1 and the noscript notice', () => {
    expect(document.querySelector('a[href="tel:112"]')?.textContent).toContain('112')
    expect(document.querySelectorAll('h1')).toHaveLength(1)
    expect(document.body.innerHTML).toContain('In an emergency call 112 now.')
  })

  it('matches the reference chrome: util bar, masthead, double rule, principle strip and the phone bar', () => {
    const util = document.querySelector('.util')!
    expect(util.querySelector('nav[aria-label="Primary"] a[href="/offline"]')).not.toBeNull()
    expect(util.querySelector('a.shell-sos[href="tel:112"]')?.textContent).toBe('Call 112')
    expect(document.querySelector('.mast .title a[href="/"]')?.textContent).toMatch(/SARTHI-112\s+Live\s+Bulletin/)
    expect(document.querySelector('.mast .edition')?.textContent).toContain('Every status re-verified on view')
    expect(document.querySelectorAll('.principle > div')).toHaveLength(4)
    const bar = document.querySelector('nav.bottom[aria-label="Emergency actions"]')!
    expect(bar.querySelector('a.b112[href="tel:112"]')).not.toBeNull()
    expect(bar.querySelector('a[href="/witness"]')).not.toBeNull()
    expect(document.querySelector('.nums table')).not.toBeNull()
    expect(document.body.textContent).toContain('Verify locally')
  })

  it('lists every number from offline_numbers.json', () => {
    for (const entry of numbers) {
      const digits = entry.number.replace(/\D/g, '')
      expect(document.querySelector(`a[href="tel:${digits}"]`), entry.number).not.toBeNull()
    }
  })
})

describe('static shell raw HTML', () => {
  const raw = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8')

  it('index.html keeps the positioning h1 verbatim', () => {
    expect(raw('index.html')).toContain("<h1>Information goes stale. Actions shouldn't.</h1>")
  })

  it('offline.html has the mesh marker the backend replaces, and nothing else claims an APK', () => {
    const html = raw('offline.html')
    expect(html.match(/<!--MESH_BLOCK-->/g)).toHaveLength(1)
    expect(html).not.toMatch(/\.apk|SHA-256/)
  })

  it('loads no third-party resources (CSP stays self)', () => {
    for (const file of ['index.html', 'offline.html']) expect(raw(file)).not.toMatch(/(href|src)="https?:\/\//)
  })
})

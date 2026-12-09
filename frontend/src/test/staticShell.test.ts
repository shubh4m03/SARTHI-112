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

  it('lists every number from offline_numbers.json', () => {
    for (const entry of numbers) {
      const digits = entry.number.replace(/\D/g, '')
      expect(document.querySelector(`a[href="tel:${digits}"]`), entry.number).not.toBeNull()
    }
  })
})

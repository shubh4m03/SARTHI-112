import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { screen } from '@testing-library/react'
import { matchRoutes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { FEATURES } from '@/lib/features'
import Home from '@/pages/Home'
import { routes } from '@/routes'
import { renderPage } from './render'

/** Paths the server answers itself (not React routes). */
const SERVER_PATHS = new Set(['/offline', '/robots.txt', '/sitemap.xml'])

/** True when the path reaches a real page: a route other than the catch-all NotFound. */
function resolves(path: string): boolean {
  if (SERVER_PATHS.has(path)) return true
  const matches = matchRoutes(routes, path)
  const last = matches?.[matches.length - 1]
  return last !== undefined && last.route.path !== '*'
}

function internalHrefs(hrefs: (string | null)[]): string[] {
  return hrefs
    .filter((h): h is string => h !== null && h.startsWith('/') && !h.startsWith('//'))
    .map((h) => h.split(/[?#]/)[0])
}

describe('internal links never point at a missing page', () => {
  it('the route table itself treats an unknown path as not found', () => {
    expect(resolves('/no-such-page')).toBe(false)
    expect(resolves('/witness')).toBe(true)
    expect(resolves('/c/abc123')).toBe(true)
  })

  it('every internal link on Home and in the layout nav resolves', async () => {
    renderPage(<Home />)
    await screen.findByTestId('act-now')
    const hrefs = internalHrefs(
      Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href')),
    )
    expect(hrefs.length).toBeGreaterThan(3)
    expect(hrefs.filter((h) => !resolves(h))).toEqual([])
    expect(hrefs.filter((h) => h.startsWith('/console'))).toEqual([])
  })

  it('shows the demo link on Home and /demo resolves to its page', async () => {
    expect(FEATURES.demo).toBe(true)
    expect(resolves('/demo')).toBe(true) // the flag may only be on once the route exists
    renderPage(<Home />)
    await screen.findByTestId('act-now')
    const link = document.querySelector('a[href="/demo"]')
    expect(link).not.toBeNull()
    expect(link).toHaveAccessibleName(/Watch an instruction get revoked/i)
  })

  it.each(['index.html', 'offline.html'])('every internal link in the no-JS %s resolves', (file) => {
    const html = readFileSync(resolve(process.cwd(), file), 'utf-8')
    const hrefs = internalHrefs(Array.from(html.matchAll(/href="([^"]+)"/g), (m) => m[1]))
      .filter((h) => !/\.(css|png|svg|ico|webmanifest|json|js)$/.test(h))
    expect(hrefs.filter((h) => !resolves(h))).toEqual([])
    expect(hrefs.filter((h) => h.startsWith('/console'))).toEqual([])
  })

  it('no citizen page or static shell links to the authority desk', () => {
    for (const file of ['index.html', 'offline.html', 'public/sitemap.xml']) {
      expect(readFileSync(resolve(process.cwd(), file), 'utf-8')).not.toMatch(/\/console/)
    }
    expect(readFileSync(resolve(process.cwd(), 'public/robots.txt'), 'utf-8')).toMatch(/^Disallow: \/console$/m)
  })
})

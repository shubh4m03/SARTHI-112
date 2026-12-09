import { afterEach, describe, expect, it, vi } from 'vitest'
import indexHtml from '../../index.html?raw'
import viteConfig from '../../vite.config.ts?raw'

// Build output, when `npm run build` has run. Missing files make the dist checks skip.
const dist = import.meta.glob<string>(['../../dist/index.html', '../../dist/sw.js', '../../dist/manifest.webmanifest'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
const built = (name: string) => dist[`../../dist/${name}`]

interface CardCachePlugin {
  cacheWillUpdate(p: { request: Request; response: Response }): Promise<Response | null>
  cachedResponseWillBeUsed(p: { cachedResponse?: Response | null; request: Request }): Promise<Response | null>
}

/** Runs the exact plugin code that generateSW serialises into sw.js. */
function cardCachePlugin(): CardCachePlugin {
  const start = viteConfig.indexOf('// card-cache-plugin:start')
  const end = viteConfig.indexOf('// card-cache-plugin:end')
  const src = viteConfig.slice(viteConfig.indexOf('\n', start), end).trim().replace(/,$/, '')
  return new Function(`return (${src})`)() as CardCachePlugin
}

const card = (status = 200) =>
  new Response(status === 200 ? '{"id":"x"}' : null, { status, headers: { ETag: '"e1"' } })
const req = new Request('https://sarthi.test/api/cards/x')

afterEach(() => vi.unstubAllGlobals())

describe('service worker card cache plugin', () => {
  it('stamps x-fetched-at on cached 200s and keeps the body', async () => {
    const before = Date.now()
    const out = await cardCachePlugin().cacheWillUpdate({ request: req, response: card() })
    expect(out?.status).toBe(200)
    expect(Number(out?.headers.get('x-fetched-at'))).toBeGreaterThanOrEqual(before)
    expect(out?.headers.get('ETag')).toBe('"e1"')
    expect(await out?.text()).toBe('{"id":"x"}')
  })

  it('never caches 304s or errors', async () => {
    const p = cardCachePlugin()
    expect(await p.cacheWillUpdate({ request: req, response: card(304) })).toBeNull()
    expect(await p.cacheWillUpdate({ request: req, response: card(500) })).toBeNull()
  })

  it('a 404 deletes the cached copy so a revoked card never shows offline', async () => {
    const del = vi.fn().mockResolvedValue(true)
    const open = vi.fn().mockResolvedValue({ delete: del })
    vi.stubGlobal('caches', { open })
    expect(await cardCachePlugin().cacheWillUpdate({ request: req, response: card(404) })).toBeNull()
    expect(open).toHaveBeenCalledWith('sarthi-cards')
    expect(del).toHaveBeenCalledWith('https://sarthi.test/api/cards/x')
  })

  it('marks responses served from cache with x-from-cache: 1', async () => {
    const p = cardCachePlugin()
    const cached = new Response('{"id":"x"}', { status: 200, headers: { 'x-fetched-at': '123' } })
    const out = await p.cachedResponseWillBeUsed({ cachedResponse: cached, request: req })
    expect(out?.headers.get('x-from-cache')).toBe('1')
    expect(out?.headers.get('x-fetched-at')).toBe('123')
    expect(await p.cachedResponseWillBeUsed({ cachedResponse: null, request: req })).toBeNull()
  })

  it('never serves a cached card past its expire_at, and drops it', async () => {
    const del = vi.fn().mockResolvedValue(true)
    vi.stubGlobal('caches', { open: vi.fn().mockResolvedValue({ delete: del }) })
    const p = cardCachePlugin()
    const old = new Response(JSON.stringify({ id: 'x', expire_at: '2000-01-01T00:00:00Z' }), { status: 200 })
    expect(await p.cachedResponseWillBeUsed({ cachedResponse: old, request: req })).toBeNull()
    expect(del).toHaveBeenCalledWith('https://sarthi.test/api/cards/x')
    const live = new Response(JSON.stringify({ id: 'x', expire_at: '2099-01-01T00:00:00Z' }), { status: 200 })
    expect((await p.cachedResponseWillBeUsed({ cachedResponse: live, request: req }))?.headers.get('x-from-cache')).toBe('1')
  })
})

describe('PWA shell config', () => {
  it('index.html has a theme colour and no inline script (CSP)', () => {
    expect(indexHtml).toMatch(/<meta name="theme-color" content="#[0-9a-f]{6}"/)
    for (const tag of indexHtml.match(/<script\b[^>]*>/g) ?? []) expect(tag).toMatch(/\ssrc=/)
  })

  it('only GET /api/cards/{id} is runtime-cached, network first', () => {
    expect(viteConfig).toContain("handler: 'NetworkFirst'")
    expect(viteConfig).toContain('networkTimeoutSeconds: 4')
    expect(viteConfig).not.toContain('StaleWhileRevalidate')
    expect(viteConfig.match(/urlPattern:/g)).toHaveLength(1)
    expect(viteConfig).toContain("navigateFallbackDenylist: [/^\\/api\\//]")
  })

  it.skipIf(!built('index.html'))('built index.html links the manifest and registers the SW from a file', () => {
    const html = built('index.html')
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest">')
    expect(html).toContain('src="/registerSW.js"')
    for (const tag of html.match(/<script\b[^>]*>/g) ?? []) expect(tag).toMatch(/\ssrc=/)
  })

  it.skipIf(!built('manifest.webmanifest'))('manifest names the app and its icons', () => {
    const m = JSON.parse(built('manifest.webmanifest')) as Record<string, unknown> & { icons: { src: string; purpose?: string }[] }
    expect(m).toMatchObject({ name: 'SARTHI-112', short_name: 'SARTHI-112', start_url: '/', display: 'standalone' })
    expect(m.icons.map((i) => i.src)).toEqual(['/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png'])
    expect(m.icons[2].purpose).toBe('maskable')
  })

  it.skipIf(!built('sw.js'))('sw.js precaches the lazy route chunks and serves /index.html for navigations', () => {
    const sw = built('sw.js')
    expect(sw).toMatch(/assets\/CardPage-[\w-]+\.js/)
    expect(sw).toContain('createHandlerBoundToURL("/index.html")')
    expect(sw).toContain('x-from-cache')
    expect(sw).toContain('networkTimeoutSeconds:4')
  })

  it('a new service worker takes over at once (skipWaiting + clientsClaim)', () => {
    expect(viteConfig).toContain('skipWaiting: true')
    expect(viteConfig).toContain('clientsClaim: true')
  })

  it.skipIf(!built('sw.js'))('built sw.js calls skipWaiting() and clientsClaim()', () => {
    const sw = built('sw.js')
    expect(sw).toContain('skipWaiting()')
    expect(sw).toMatch(/clientsClaim\(\)/)
  })
})

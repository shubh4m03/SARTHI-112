import { ApiError, checkMessage, fetchCard } from '@/lib/api'
import { jsonResponse, makeCard } from './fixtures'

afterEach(() => vi.unstubAllGlobals())

describe('fetchCard', () => {
  it('returns card and etag on 200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeCard(), { etag: '"e1"' })))
    const res = await fetchCard('abc123def456ghij')
    expect(res).toMatchObject({ status: 'ok', etag: '"e1"' })
  })

  it('sends If-None-Match and handles 304', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 304 }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await fetchCard('abc123def456ghij', '"e1"')
    expect(res).toEqual({ status: 'not-modified' })
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ 'If-None-Match': '"e1"' })
  })

  it('maps 404 to not-found', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })))
    expect(await fetchCard('abc123def456ghij')).toEqual({ status: 'not-found' })
  })
})

describe('checkMessage errors are generic codes', () => {
  it.each([
    [429, 'rate-limited'],
    [413, 'invalid'],
    [500, 'server'],
  ])('status %i -> %s', async (status, code) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"detail":"secret internals"}', { status })))
    const err = await checkMessage({ text: 'x' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).code).toBe(code)
    expect((err as ApiError).message).not.toContain('secret')
  })

  it('network failure -> network', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    const err = await checkMessage({ text: 'x' }).catch((e: unknown) => e)
    expect((err as ApiError).code).toBe('network')
  })
})

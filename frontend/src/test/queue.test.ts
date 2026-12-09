import { ApiError } from '@/lib/api'
import {
  addDraft,
  analyzeReport,
  deleteDraft,
  flushQueue,
  isUnreachable,
  listDrafts,
  MAX_IMAGE_BYTES,
  MAX_SEND_ATTEMPTS,
  memoryStore,
  setQueueStore,
  type Draft,
} from '@/lib/queue'

const input = { text: 'aag lagi hai', gps: { lat: 31.253612, lng: 75.703749, accuracy: 12.4 }, lang: 'hi' as const }

beforeEach(() => setQueueStore(memoryStore()))
afterEach(() => vi.unstubAllGlobals())

describe('report queue', () => {
  it('stores a draft with coarse GPS, ISO capture time and language', async () => {
    const at = new Date('2026-12-09T10:05:00Z')
    const d = await addDraft(input, at)
    expect(d.gps).toEqual({ lat: 31.254, lng: 75.704, accuracy: 100 })
    expect(d.capturedAt).toBe('2026-12-09T10:05:00.000Z')
    expect(d.lang).toBe('hi')
    expect(await listDrafts()).toEqual([d])
  })

  it('keeps a photo under 1 MB and skips one of 1 MB or more', async () => {
    const small = await addDraft({ ...input, image: new Blob([new Uint8Array(1000)]), exifTime: '2026:12:09 10:00:00' })
    const big = await addDraft({ ...input, image: new Blob([new Uint8Array(MAX_IMAGE_BYTES)]) })
    expect(small.image?.size).toBe(1000)
    expect(small.exifTime).toBe('2026:12:09 10:00:00')
    expect(big.image).toBeUndefined()
    expect(big.exifTime).toBeUndefined()
  })

  it('lists oldest first and deletes on request', async () => {
    const b = await addDraft(input, new Date('2026-12-09T10:10:00Z'))
    const a = await addDraft(input, new Date('2026-12-09T10:00:00Z'))
    expect((await listDrafts()).map((d) => d.id)).toEqual([a.id, b.id])
    await deleteDraft(a.id)
    expect((await listDrafts()).map((d) => d.id)).toEqual([b.id])
  })

  it('flushes in order and removes sent drafts', async () => {
    const a = await addDraft(input, new Date('2026-12-09T10:00:00Z'))
    const b = await addDraft({ ...input, text: 'second' }, new Date('2026-12-09T10:01:00Z'))
    const seen: string[] = []
    const done = await flushQueue(async (d: Draft) => {
      seen.push(d.id)
      return d.text.length
    })
    expect(seen).toEqual([a.id, b.id])
    expect(done.map((s) => s.result)).toEqual([12, 6])
    expect(done[0].analyzedAt).toBeInstanceOf(Date)
    expect(await listDrafts()).toEqual([])
  })

  it('keeps a draft when the send fails and stops on a network error', async () => {
    await addDraft(input, new Date('2026-12-09T10:00:00Z'))
    await addDraft(input, new Date('2026-12-09T10:01:00Z'))
    const send = vi.fn().mockRejectedValue(new ApiError('network'))
    expect(await flushQueue(send)).toEqual([])
    expect(send).toHaveBeenCalledTimes(1)
    expect(await listDrafts()).toHaveLength(2)
  })

  it('keeps a rejected (4xx) draft but still sends the next one', async () => {
    const a = await addDraft(input, new Date('2026-12-09T10:00:00Z'))
    await addDraft(input, new Date('2026-12-09T10:01:00Z'))
    const send = vi.fn().mockRejectedValueOnce(new ApiError('invalid')).mockResolvedValueOnce('ok')
    expect(await flushQueue(send)).toHaveLength(1)
    expect((await listDrafts()).map((d) => d.id)).toEqual([a.id])
  })

  it('runs one flush at a time: concurrent callers never send a draft twice', async () => {
    await addDraft(input, new Date('2026-12-09T10:00:00Z'))
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const send = vi.fn(async () => {
      await gate
      return 'ok'
    })
    const first = flushQueue(send)
    const second = flushQueue(send)
    release()
    const [a, b] = await Promise.all([first, second])
    expect(send).toHaveBeenCalledTimes(1)
    expect(a.length + b.length).toBe(1)
  })

  it('keeps the result for the next caller when the first caller has gone', async () => {
    await addDraft(input, new Date('2026-12-09T10:00:00Z'))
    let alive = true
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const first = flushQueue(
      async () => {
        await gate
        return 'analysed'
      },
      { active: () => alive },
    )
    alive = false // unmounted mid-flush
    release()
    expect(await first).toEqual([])
    const send = vi.fn()
    const later = await flushQueue(send)
    expect(send).not.toHaveBeenCalled()
    expect(later.map((x) => x.result)).toEqual(['analysed'])
  })

  it('keeps a draft and stops when the reply analysed nothing (AI busy)', async () => {
    await addDraft(input, new Date('2026-12-09T10:00:00Z'))
    await addDraft(input, new Date('2026-12-09T10:01:00Z'))
    const send = vi.fn().mockResolvedValue({ busy: true })
    expect(await flushQueue(send, { keep: (r: { busy: boolean }) => r.busy })).toEqual([])
    expect(send).toHaveBeenCalledTimes(1)
    const left = await listDrafts()
    expect(left).toHaveLength(2)
    expect(left[0].attempts ?? 0).toBe(0)
  })

  it('stops sending a draft automatically after MAX_SEND_ATTEMPTS tries', async () => {
    await addDraft(input, new Date('2026-12-09T10:00:00Z'))
    const send = vi.fn().mockRejectedValue(new ApiError('network'))
    for (let i = 0; i < MAX_SEND_ATTEMPTS + 2; i++) await flushQueue(send)
    expect(send).toHaveBeenCalledTimes(MAX_SEND_ATTEMPTS)
    expect(await listDrafts()).toHaveLength(1)
  })

  it('treats network, timeout and 5xx as unreachable, 4xx as not', () => {
    expect(isUnreachable(new ApiError('network'))).toBe(true)
    expect(isUnreachable(new ApiError('server'))).toBe(true)
    expect(isUnreachable(new TypeError('x'))).toBe(true)
    expect(isUnreachable(new ApiError('invalid'))).toBe(false)
    expect(isUnreachable(new ApiError('rate-limited'))).toBe(false)
  })

  it('sends the draft capture time and coarse GPS to the analyze API', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const d = await addDraft(input, new Date('2026-12-09T10:05:00Z'))
    await analyzeReport(d)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/witness/analyze')
    const body = init.body as FormData
    expect(body.get('captured_at')).toBe('2026-12-09T10:05:00.000Z')
    expect(body.get('lat')).toBe('31.254')
    expect(body.get('accuracy_m')).toBe('100')
    expect(body.get('image')).toBeNull()
  })
})

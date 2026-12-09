// Report queue: drafts saved on this phone while offline, sent in order when back online.
// Draft content (text, coordinates, photo) never leaves the phone except to /api/witness/analyze,
// and is never logged.
import { ApiError, request, type AnalyzeResponse, type SampleId } from '@/lib/api'
import type { Lang } from '@/lib/i18n'

export interface Draft {
  id: string
  text: string
  /** Coarse: rounded to 3 decimals (about 100 m). */
  gps: { lat: number; lng: number; accuracy: number } | null
  capturedAt: string
  image?: Blob
  exifTime?: string | null
  lang: Lang
  /** Automatic send tries so far (see MAX_SEND_ATTEMPTS). */
  attempts?: number
}

export interface KV {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
  del(key: string): Promise<void>
  keys(): Promise<string[]>
  values(): Promise<unknown[]>
}

export const MAX_IMAGE_BYTES = 1024 * 1024
const STORE = 'drafts'

/** Minimal promisified IndexedDB key-value store (idb-keyval style): one DB, one object store. */
export function idbStore(dbName = 'sarthi-queue'): KV {
  let db: Promise<IDBDatabase> | null = null
  const open = () =>
    (db ??= new Promise((resolve, reject) => {
      const r = indexedDB.open(dbName, 1)
      r.onupgradeneeded = () => r.result.createObjectStore(STORE)
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => {
        db = null
        reject(r.error)
      }
    }))
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    open().then(
      (d) =>
        new Promise<T>((resolve, reject) => {
          const tx = d.transaction(STORE, mode)
          const r = fn(tx.objectStore(STORE))
          tx.oncomplete = () => resolve(r.result)
          tx.onerror = tx.onabort = () => reject(tx.error ?? r.error)
        }),
    )
  return {
    get: (k) => run('readonly', (s) => s.get(k)),
    set: (k, v) => run('readwrite', (s) => s.put(v, k)).then(() => undefined),
    del: (k) => run('readwrite', (s) => s.delete(k)).then(() => undefined),
    keys: () => run('readonly', (s) => s.getAllKeys()).then((ks) => ks.map(String)),
    values: () => run('readonly', (s) => s.getAll()),
  }
}

/** In-memory store: used where IndexedDB is missing (old browsers, tests). Lost on reload. */
export function memoryStore(): KV {
  const m = new Map<string, unknown>()
  return {
    get: async (k) => m.get(k),
    set: async (k, v) => void m.set(k, v),
    del: async (k) => void m.delete(k),
    keys: async () => [...m.keys()],
    values: async () => [...m.values()],
  }
}

let store: KV | null = null
const kv = () => (store ??= typeof indexedDB === 'undefined' ? memoryStore() : idbStore())

/** Swap the store (tests). */
export function setQueueStore(s: KV): void {
  store = s
  resetQueueState()
}

const coarse = (n: number) => Math.round(n * 1000) / 1000

export interface DraftInput {
  text: string
  gps: { lat: number; lng: number; accuracy: number } | null
  image?: Blob | null
  exifTime?: string | null
  lang: Lang
}

/** Stores a report draft on the device (coarsened GPS, image only under the size cap) and returns it. */
export async function addDraft(input: DraftInput, capturedAt = new Date()): Promise<Draft> {
  const draft: Draft = {
    id: `${capturedAt.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    text: input.text,
    // Rounding moves the point up to ~75 m, so accuracy never claims better than 100 m.
    gps: input.gps
      ? { lat: coarse(input.gps.lat), lng: coarse(input.gps.lng), accuracy: Math.max(100, Math.round(input.gps.accuracy)) }
      : null,
    capturedAt: capturedAt.toISOString(),
    lang: input.lang,
  }
  if (input.image && input.image.size < MAX_IMAGE_BYTES) {
    draft.image = input.image
    draft.exifTime = input.exifTime ?? null
  }
  await kv().set(draft.id, draft)
  return draft
}

/** Oldest first. */
export async function listDrafts(): Promise<Draft[]> {
  const all = (await kv().values()) as Draft[]
  return all.sort((a, b) => a.capturedAt.localeCompare(b.capturedAt))
}

/** Deletes a stored draft by id. */
export function deleteDraft(id: string): Promise<void> {
  return kv().del(id)
}

export interface Sent<R> {
  draft: Draft
  result: R
  analyzedAt: Date
}

/** A draft is sent automatically at most this many times (each try may spend AI quota). */
export const MAX_SEND_ATTEMPTS = 3

export interface FlushOptions<R> {
  /** A reply that analysed nothing (AI busy): keep the draft and stop, as if offline. */
  keep?: (result: R) => boolean
  /** False once the caller has gone (unmounted): its results then wait for the next caller. */
  active?: () => boolean
}

// One flush per page: every caller (each Witness mount, each 'online' event) shares it.
let inflight: Promise<void> | null = null
// Results not yet shown. A later mount reads them, so an unmount mid-flush loses nothing.
let unclaimed: Sent<unknown>[] = []

async function runFlush<R>(send: (d: Draft) => Promise<R>, opts: FlushOptions<R>): Promise<void> {
  for (const draft of await listDrafts()) {
    const attempts = draft.attempts ?? 0
    if (attempts >= MAX_SEND_ATTEMPTS) continue // left for the user to delete or keep
    // Counted before sending: a timed-out request may still have been analysed on the server.
    await kv().set(draft.id, { ...draft, attempts: attempts + 1 })
    try {
      const result = await send(draft)
      if (opts.keep?.(result)) {
        // Nothing analysed: not a spent try (unless the user deleted the draft meanwhile).
        if (await kv().get(draft.id)) await kv().set(draft.id, { ...draft, attempts })
        break
      }
      await deleteDraft(draft.id)
      unclaimed.push({ draft, result, analyzedAt: new Date() })
    } catch (e) {
      if (isUnreachable(e)) break
    }
  }
}

/**
 * Sends drafts oldest first. A sent draft is removed. On a network or server error, or an AI-busy
 * reply, the draft is kept and flushing stops; a rejected draft (4xx) is kept for the user to
 * delete. Only one flush runs per page (other tabs wait on a Web Lock where supported).
 * Returns every analysed result not yet claimed, and claims them.
 */
export async function flushQueue<R>(send: (d: Draft) => Promise<R>, opts: FlushOptions<R> = {}): Promise<Sent<R>[]> {
  if (!inflight) {
    const run = () => runFlush(send, opts)
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
    inflight = (locks ? locks.request('sarthi-queue', run) : run()).finally(() => {
      inflight = null
    })
  }
  await inflight
  return opts.active?.() === false ? [] : claimSent<R>()
}

/** Analysed results waiting to be shown (taken once). */
export function claimSent<R>(): Sent<R>[] {
  const out = unclaimed as Sent<R>[]
  unclaimed = []
  return out
}

/** Tests: forget results and any flush state. */
export function resetQueueState(): void {
  inflight = null
  unclaimed = []
}

/** Network down, timeout or 5xx: show offline guidance. 4xx keeps the normal error message. */
export function isUnreachable(e: unknown): boolean {
  return !(e instanceof ApiError) || e.code === 'network' || e.code === 'server'
}

/** Longer than the server's whole-step deadline (35 s, backend gemini/structured.py), so the
 * browser never gives up on work the server is still finishing and then re-sends it. */
export const ANALYZE_TIMEOUT_MS = 55_000

export interface ReportInput {
  text: string
  image?: Blob | null
  gps?: { lat: number; lng: number; accuracy: number } | null
  capturedAt: string
  exifTime?: string | null
  /** Untouched sample report only (never stored in drafts); sent as sample_id. */
  sampleId?: SampleId | null
}

/** POST /api/witness/analyze with the real capture time and a timeout (a timeout counts as a network error). */
export function analyzeReport(input: ReportInput, timeoutMs = ANALYZE_TIMEOUT_MS): Promise<AnalyzeResponse> {
  const fd = new FormData()
  fd.append('text', input.text)
  if (input.image) fd.append('image', input.image, 'photo.jpg')
  if (input.gps) {
    fd.append('lat', String(input.gps.lat))
    fd.append('lng', String(input.gps.lng))
    fd.append('accuracy_m', String(Math.round(input.gps.accuracy)))
  }
  fd.append('captured_at', input.capturedAt)
  if (input.exifTime) fd.append('exif_time', input.exifTime)
  if (input.sampleId) fd.append('sample_id', input.sampleId)
  const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined
  return request<AnalyzeResponse>('/api/witness/analyze', { method: 'POST', body: fd, signal })
}

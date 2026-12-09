import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchCard, type CardView } from './api'
import { getSavedCard, removeSavedCard, saveCard } from './savedCards'

export type LiveCard =
  | { state: 'loading' }
  | { state: 'not-found' }
  | { state: 'error' }
  | {
      state: 'ok'
      card: CardView
      changedAt: number | null
      /** True when the status shown can't be re-checked right now (offline, failed fetch, or cached copy). */
      offline: boolean
      /** ms epoch of the last response that really came from the server. */
      verifiedAt: number | null
    }

/** Shared-card poll interval. 10 s keeps a free-tier server comfortable; 304s keep each poll tiny. */
export const POLL_MS = 10_000

/** Signature of what the authority can change. A different value means "the card changed". */
function signature(card: CardView): string {
  return `${card.verdict}|${card.official?.version ?? 0}|${card.official?.state ?? ''}`
}

const latest = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.max(a, b))

const browserOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

/**
 * Loads a shared card and polls it every POLL_MS (10 s) with If-None-Match (304 when unchanged).
 * Polling pauses while the tab is hidden and resumes, with an immediate check, when visible.
 * Offline (no network, a failed fetch, or the service worker's cached copy) never passes as current:
 * the last card stays on screen with offline: true and the time it was last verified.
 */
export function useLiveCard(id: string, intervalMs = POLL_MS): LiveCard {
  const [live, setLive] = useState<LiveCard>({ state: 'loading' })
  const etag = useRef<string | null>(null)
  const last = useRef<CardView | null>(null)

  const markOffline = useCallback(() => {
    setLive((cur) => (cur.state === 'ok' && !cur.offline ? { ...cur, offline: true } : cur))
  }, [])

  const tick = useCallback(async () => {
    try {
      const res = await fetchCard(id, etag.current)
      if (res.status === 'not-modified') {
        const now = Date.now()
        if (last.current) saveCard(id, last.current, now)
        setLive((cur) => (cur.state === 'ok' ? { ...cur, offline: browserOffline(), verifiedAt: now } : cur))
        return
      }
      if (res.status === 'not-found') {
        removeSavedCard(id)
        setLive({ state: 'not-found' })
        return
      }
      const prev = last.current
      const changed = prev !== null && signature(prev) !== signature(res.card)
      etag.current = res.etag
      last.current = res.card
      const verifiedAt = res.fromCache ? latest(res.fetchedAt, getSavedCard(id)?.verifiedAt ?? null) : Date.now()
      if (!res.fromCache && verifiedAt !== null) saveCard(id, res.card, verifiedAt)
      setLive((cur) => ({
        state: 'ok',
        card: res.card,
        changedAt: changed ? Date.now() : cur.state === 'ok' ? cur.changedAt : null,
        offline: res.fromCache || browserOffline(),
        // A cached copy can be older than our last 304, and may lack a timestamp: keep the latest we know.
        verifiedAt: latest(verifiedAt, cur.state === 'ok' ? cur.verifiedAt : null),
      }))
    } catch {
      if (last.current !== null) {
        // Keep showing the last good card, marked as not re-checkable.
        markOffline()
        return
      }
      const saved = getSavedCard(id)
      if (saved) {
        last.current = saved.card
        setLive({ state: 'ok', card: saved.card, changedAt: null, offline: true, verifiedAt: saved.verifiedAt })
      } else setLive({ state: 'error' })
    }
  }, [id, markOffline])

  useEffect(() => {
    etag.current = null
    last.current = null
    let timer: ReturnType<typeof setInterval> | null = null
    const start = () => {
      if (timer === null) timer = setInterval(tick, intervalMs)
    }
    const stop = () => {
      if (timer !== null) clearInterval(timer)
      timer = null
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stop()
      else {
        void tick()
        start()
      }
    }
    const onOnline = () => void tick()
    void tick()
    if (document.visibilityState !== 'hidden') start()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', markOffline)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', markOffline)
    }
  }, [tick, markOffline, intervalMs])

  return live
}

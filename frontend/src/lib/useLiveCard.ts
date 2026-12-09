import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchCard, type CardView } from './api'

export type LiveCard =
  | { state: 'loading' }
  | { state: 'not-found' }
  | { state: 'error' }
  | { state: 'ok'; card: CardView; changedAt: number | null }

export const POLL_MS = 5000

/** Signature of what the authority can change. A different value means "the card changed". */
function signature(card: CardView): string {
  return `${card.verdict}|${card.official?.version ?? 0}|${card.official?.state ?? ''}`
}

/**
 * Loads a shared card and polls it every 5 s with If-None-Match (304 when unchanged).
 * Polling pauses while the tab is hidden and resumes, with an immediate check, when visible.
 */
export function useLiveCard(id: string, intervalMs = POLL_MS): LiveCard {
  const [live, setLive] = useState<LiveCard>({ state: 'loading' })
  const etag = useRef<string | null>(null)
  const last = useRef<CardView | null>(null)

  const tick = useCallback(async () => {
    try {
      const res = await fetchCard(id, etag.current)
      if (res.status === 'not-modified') return
      if (res.status === 'not-found') {
        setLive({ state: 'not-found' })
        return
      }
      const prev = last.current
      const changed = prev !== null && signature(prev) !== signature(res.card)
      etag.current = res.etag
      last.current = res.card
      setLive((cur) => ({
        state: 'ok',
        card: res.card,
        changedAt: changed ? Date.now() : cur.state === 'ok' ? cur.changedAt : null,
      }))
    } catch {
      // Keep showing the last good card; only show an error if we never loaded one.
      if (last.current === null) setLive({ state: 'error' })
    }
  }, [id])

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
    void tick()
    if (document.visibilityState !== 'hidden') start()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [tick, intervalMs])

  return live
}

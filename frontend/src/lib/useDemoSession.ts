import { useCallback, useEffect, useRef, useState } from 'react'
import type { StampStatus } from '@/components/bulletin/Stamp'
import { fetchCard, fetchDemo, type CardView, type DemoView, type Verdict } from '@/lib/api'

const CONTRADICTS = 'contradicts_active_alert'

/** Demo poll interval: fast enough to show the 12 s and 24 s changes as they happen. */
export const DEMO_POLL_MS = 2_000
/** After this many seconds nothing else changes: one final fetch, then polling stops. */
export const DEMO_END_S = 30

const ACTION_STAMP: Record<Verdict, StampStatus> = {
  OFFICIAL_ACTIVE: 'VERIFIED',
  OFFICIAL_UPDATED: 'SUPERSEDED',
  OFFICIAL_CANCELLED: 'REVOKED',
  OFFICIAL_EXPIRED: 'EXPIRED',
  OFFICIAL_UPCOMING: 'CORROBORATED',
  NO_OFFICIAL_MATCH: 'UNCONFIRMED',
  CANNOT_CHECK: 'NEEDS_REVIEW',
}

/** Stamp status for a card's verdict; NEEDS_REVIEW when there is no verdict. */
export const actionStamp = (card: CardView): StampStatus => (card.verdict ? ACTION_STAMP[card.verdict] : 'NEEDS_REVIEW')
/** True when the card's risk reasons say it contradicts an active alert. */
export const contradicts = (card: CardView): boolean => card.risk?.reasons.includes(CONTRADICTS) ?? false

type Session = {
  demo: DemoView | null
  action: CardView | null
  forward: CardView | null
  finished: boolean
  gone: boolean
}

const EMPTY: Session = { demo: null, action: null, forward: null, finished: false, gone: false }

/**
 * Polls the demo session every 2 s while the tab is visible (paused when hidden, with an immediate
 * check on return), using ETags so unchanged polls are 304s. Stops after t+30 s with a final fetch.
 */
export function useDemoSession(sessionId: string | null, intervalMs = DEMO_POLL_MS): Session {
  const [s, setS] = useState<Session>(EMPTY)
  const etags = useRef<Record<string, string | null>>({})
  const skew = useRef(0)
  const started = useRef<number | null>(null)
  const done = useRef(false)
  const last = useRef<DemoView | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  const stop = useCallback(() => {
    if (timer.current !== null) clearInterval(timer.current)
    timer.current = null
  }, [])

  const tick = useCallback(async () => {
    if (!sessionId || done.current) return
    try {
      const d = await fetchDemo(sessionId, etags.current.demo)
      if (d.status === 'not-found') {
        done.current = true
        stop()
        setS((cur) => ({ ...cur, gone: true }))
        return
      }
      let demo: DemoView | null = null
      if (d.status === 'ok') {
        demo = d.data
        etags.current.demo = d.etag
        skew.current = Date.parse(d.data.now) - Date.now()
        started.current = Date.parse(d.data.started_at)
      }
      const cards: Partial<Pick<Session, 'action' | 'forward'>> = {}
      if (demo) last.current = demo
      const ids = { action: last.current?.action_card_id ?? null, forward: last.current?.forward_card_id ?? null }
      for (const role of ['action', 'forward'] as const) {
        const id = ids[role]
        if (!id) continue
        const res = await fetchCard(id, etags.current[role])
        if (res.status === 'ok') {
          etags.current[role] = res.etag
          cards[role] = res.card
        }
      }
      const elapsed = started.current === null ? 0 : (Date.now() + skew.current - started.current) / 1000
      const finished = elapsed >= DEMO_END_S
      if (finished) {
        // This was the final fetch: nothing changes after t+30 s.
        done.current = true
        stop()
      }
      setS((cur) => ({ ...cur, ...(demo ? { demo } : {}), ...cards, finished }))
    } catch {
      // A failed poll keeps the last state; the next tick tries again.
    }
  }, [sessionId, stop])

  useEffect(() => {
    etags.current = {}
    skew.current = 0
    started.current = null
    last.current = null
    done.current = false
    setS(EMPTY)
    if (!sessionId) return
    const start = () => {
      if (timer.current === null && !done.current) timer.current = setInterval(() => void tick(), intervalMs)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stop()
      else if (!done.current) {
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
  }, [sessionId, tick, stop, intervalMs])

  return s
}

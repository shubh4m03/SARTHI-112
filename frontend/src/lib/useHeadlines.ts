import { useCallback, useEffect, useRef, useState } from 'react'
import { getHeadlines, type HeadlinesResponse, type HeadlineView } from './api'

export const HEADLINES_POLL_MS = 15_000

/** A headline the reader already saw as VERIFIED that is now SUPERSEDED or REVOKED. */
export interface StatusChange {
  key: number
  at: Date
  title: string
  status: 'SUPERSEDED' | 'REVOKED'
  replacedBy: string | null
}

export interface HeadlinesState {
  /** Last good response. null until the first one arrives (show the simulated seed meanwhile). */
  data: HeadlinesResponse | null
  /** The last poll failed (data, if any, is the last good copy). */
  failed: boolean
  /** Polite live-region text, e.g. "2 new verified headlines". */
  announcement: string
  change: StatusChange | null
  dismissChange: () => void
}

function diff(prev: HeadlineView[], next: HeadlineView[]): { fresh: number; changed: HeadlineView | null } {
  const before = new Map(prev.map((h) => [h.id, h.status]))
  let fresh = 0
  let changed: HeadlineView | null = null
  for (const h of next) {
    const was = before.get(h.id)
    if (was === undefined) {
      if (h.status === 'VERIFIED') fresh += 1
    } else if (was === 'VERIFIED' && (h.status === 'SUPERSEDED' || h.status === 'REVOKED')) {
      changed ??= h
    }
  }
  return { fresh, changed }
}

/**
 * Polls GET /api/headlines every 15 s with If-None-Match, paused while the tab is hidden (and
 * refreshed when it becomes visible). Network errors keep the last good data. The first load never
 * announces or toasts: only changes the reader could have seen do.
 */
export function useHeadlines(intervalMs = HEADLINES_POLL_MS): HeadlinesState {
  const [data, setData] = useState<HeadlinesResponse | null>(null)
  const [failed, setFailed] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [change, setChange] = useState<StatusChange | null>(null)
  const etag = useRef<string | null>(null)
  const prev = useRef<HeadlinesResponse | null>(null)
  const seq = useRef(0)

  useEffect(() => {
    let alive = true
    let inFlight = false
    const tick = async () => {
      if (document.hidden || inFlight) return
      inFlight = true
      try {
        const r = await getHeadlines(etag.current)
        if (!alive) return
        setFailed(false)
        if (r.status === 'not-modified') return
        etag.current = r.etag
        const old = prev.current
        prev.current = r.data
        if (old) {
          const { fresh, changed } = diff(old.items, r.data.items)
          if (fresh > 0) setAnnouncement(`${fresh} new verified ${fresh === 1 ? 'headline' : 'headlines'}`)
          if (changed) {
            seq.current += 1
            setChange({
              key: seq.current,
              at: new Date(),
              title: changed.title,
              status: changed.status as StatusChange['status'],
              replacedBy: changed.replaced_by?.title ?? null,
            })
          }
        }
        setData(r.data)
      } catch {
        if (alive) setFailed(true)
      } finally {
        inFlight = false
      }
    }
    void tick()
    const timer = window.setInterval(() => void tick(), intervalMs)
    const onVisible = () => {
      if (!document.hidden) void tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [intervalMs])

  const dismissChange = useCallback(() => setChange(null), [])
  return { data, failed, announcement, change, dismissChange }
}

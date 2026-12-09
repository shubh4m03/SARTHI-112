import { useEffect, useState } from 'react'

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000 // India has no daylight saving: a fixed offset is exact.
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** "THU 10 DEC 2026" and "00:14" in India Standard Time, independent of the device time zone. */
export function istParts(date: Date): { day: string; time: string } {
  const d = new Date(date.getTime() + IST_OFFSET_MS)
  return {
    day: `${DAYS[d.getUTCDay()]} ${pad(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  }
}

/** Edition number as four digits ("0412"), or an em dash until headlines exist. */
export function formatEdition(edition: number | null | undefined): string {
  return edition == null || !Number.isFinite(edition) ? '—' : pad(Math.max(0, Math.floor(edition)), 4)
}

/**
 * The day's issue number when no headline count is known: the day of the year in IST
 * (10 Dec 2026 is edition 0344). A plain calendar counter, not a claim about content.
 */
export function editionOfDay(date: Date): number {
  const d = new Date(date.getTime() + IST_OFFSET_MS)
  const start = Date.UTC(d.getUTCFullYear(), 0, 1)
  return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - start) / 86_400_000) + 1
}

/** "16:39:12" (or "2d 03:00:00"): the ticket's mono validity clock. */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86_400)
  const hms = `${pad(Math.floor((s % 86_400) / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
  return d > 0 ? `${d}d ${hms}` : hms
}

/** "2h 05m", "4m 09s": a compact mono countdown. */
export function formatRemaining(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h >= 24) return `${Math.floor(h / 24)}d ${pad(h % 24)}h`
  if (h > 0) return `${h}h ${pad(m)}m`
  return `${m}m ${pad(s % 60)}s`
}

/**
 * The current time, re-rendered every `stepMs` and aligned to the step boundary
 * (a minute clock flips on the minute, not up to 59 s late).
 */
export function useNow(stepMs = 60_000, enabled = true): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!enabled) return
    let id: ReturnType<typeof setTimeout>
    const schedule = () => {
      id = setTimeout(() => {
        setNow(new Date())
        schedule()
      }, stepMs - (Date.now() % stepMs) + 20)
    }
    schedule()
    return () => clearTimeout(id)
  }, [stepMs, enabled])
  return now
}

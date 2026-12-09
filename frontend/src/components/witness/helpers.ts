import { ApiError, type IncidentCard, type SampleId } from '@/lib/api'
import type { StampStatus } from '@/components/bulletin/Stamp'
import type { WKey } from '@/lib/witnessStrings'

export const MAX_CHARS = 2000
export const MAX_RECORD_S = 60
export const SAMPLE_REPORT =
  'Truck hit a bike near LPU main gate, do log ghayal hain, ek aadmi road pe pada hai, khoon nikal raha hai, gaadiyan abhi bhi chal rahi hain'
/** Server-side id of SAMPLE_REPORT. Sent only while the text is untouched; the server uses its own copy. */
export const SAMPLE_REPORT_ID: SampleId = 'witness-1'

export type Gps = { lat: number; lng: number; accuracy_m: number }
export type Step = 'report' | 'analyzing' | 'result' | 'offline'
export type Photo = { blob: Blob; url: string; exif: string | null }

/** Maps an API error to a witness string key (rate-limited, invalid, or generic). */
export function errorKey(e: unknown): WKey {
  if (e instanceof ApiError && e.code === 'rate-limited') return 'errRate'
  if (e instanceof ApiError && e.code === 'invalid') return 'errInvalid'
  return 'errGeneric'
}

/** Elapsed milliseconds as MM:SS. */
export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

/** Local clock time as HH:MM. */
export function formatClock(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** First `n` characters (code points, so Devanagari/Gurmukhi are not cut mid-character). */
export function clip(text: string, n: number): string {
  const chars = Array.from(text.replace(/\s+/g, ' ').trim())
  return chars.length > n ? `${chars.slice(0, n).join('')}…` : chars.join('')
}

/** Converts a GPS fix to the draft-queue shape, or null. */
export const toDraftGps = (g: Gps | null) => (g ? { lat: g.lat, lng: g.lng, accuracy: g.accuracy_m } : null)

/** Coordinates as a mono line: "31.25360, 75.70370 · ±20 m". */
export function formatCoords(lat: number, lng: number, accuracy?: number | null): string {
  const base = `${lat.toFixed(5)}, ${lng.toFixed(5)}`
  return typeof accuracy === 'number' ? `${base} · ±${Math.round(accuracy)} m` : base
}

/**
 * Display id of a witness card for the ticket ("WR-7K2Q-41"). Derived from the card's own
 * timestamp and type, never from the analysis token (that token is a credential).
 */
export function ticketId(card: Pick<IncidentCard, 'generated_at' | 'incident_type'>): string {
  let h = 0x811c9dc5
  for (const ch of `${card.generated_at}|${card.incident_type}`) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 0x01000193) >>> 0
  }
  const s = h.toString(36).toUpperCase().padStart(7, '0')
  return `WR-${s.slice(0, 4)}-${s.slice(4, 6)}`
}

/**
 * The ticket stamp for a witness card. Any conflict wins; a failed analysis needs review;
 * otherwise the incident-type row decides. A caller's own confirmation is not verification.
 */
export function cardStamp(card: Pick<IncidentCard, 'fields' | 'warnings'>): StampStatus {
  if (card.warnings.includes('analysis_failed')) return 'NEEDS_REVIEW'
  if (card.fields.some((f) => f.status === 'CONFLICT')) return 'CONFLICT'
  const type = card.fields.find((f) => f.field === 'incident_type')?.status
  if (type === 'VERIFIED') return 'VERIFIED'
  if (type === 'CORROBORATED') return 'CORROBORATED'
  return 'UNCONFIRMED'
}

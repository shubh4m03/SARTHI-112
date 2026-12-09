// SMS summary for the user's own contacts (and 112 where SMS to 112 is supported).
// Built on the phone and opened in the phone's SMS app: nothing is sent by SARTHI-112.

export interface SmsSummary {
  /** Human label, e.g. "Road crash". */
  type: string
  place?: string | null
  condition?: string | null
  gps?: { lat: number; lng: number; accuracy?: number | null } | null
  time: Date
  /**
   * Nothing was checked (offline or AI busy): the type is only a keyword guess on the phone.
   * The SMS then says "Not verified", drops the guessed type and quotes the user's own words.
   */
  unverified?: boolean
}

export const SMS_MAX = 300
const ELLIPSIS = '…'

const len = (s: string) => Array.from(s).length
const oneLine = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().replace(/[.।]+$/u, '')

/** Grapheme clusters, so a cut never splits a Devanagari or Gurmukhi syllable. */
function graphemes(s: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), (g) => g.segment)
  }
  return Array.from(s)
}

/** Cut `s` to at most `max` code points (ellipsis included), on a grapheme boundary. */
function truncate(s: string, max: number): string {
  if (len(s) <= max) return s
  if (max <= 1) return ''
  let out = ''
  for (const g of graphemes(s)) {
    if (len(out) + len(g) > max - 1) break
    out += g
  }
  return out.trimEnd() + ELLIPSIS
}

const pad = (n: number) => String(n).padStart(2, '0')
const stop = (s: string) => (s.endsWith(ELLIPSIS) ? s : `${s}.`)

function compose(type: string, place: string, condition: string, s: SmsSummary): string {
  const parts = s.unverified
    ? ['[SARTHI-112] NOT VERIFIED.', ...(condition ? [`My own words: "${condition}".`] : [])]
    : [stop(`[SARTHI-112] ${type}${place ? ` near ${place}` : ''}`), ...(condition ? [stop(condition)] : [])]
  if (s.gps) {
    const acc = s.gps.accuracy != null ? ` (±${Math.round(s.gps.accuracy)} m)` : ''
    parts.push(`GPS: ${s.gps.lat.toFixed(5)},${s.gps.lng.toFixed(5)}${acc}.`)
  }
  parts.push(`Time: ${pad(s.time.getHours())}:${pad(s.time.getMinutes())}.`)
  parts.push('Sent from my phone.')
  return parts.join(' ')
}

/**
 * "[SARTHI-112] <type> near <place>. <condition>. GPS: lat,lng (±acc m). Time: HH:MM. Sent from my phone."
 * Unverified: "[SARTHI-112] NOT VERIFIED. My own words: "<condition>". GPS: … Time: … Sent from my phone."
 * (<= 300 code points)
 */
export function buildSmsBody(s: SmsSummary): string {
  const type = oneLine(s.type) || 'Emergency'
  let place = oneLine(s.place)
  let condition = oneLine(s.condition)
  let body = compose(type, place, condition, s)
  // Shorten the condition first, then the place, then (last resort) the whole body.
  let over = len(body) - SMS_MAX
  if (over > 0 && condition) {
    condition = truncate(condition, Math.max(0, len(condition) - over))
    body = compose(type, place, condition, s)
    over = len(body) - SMS_MAX
  }
  if (over > 0 && place) {
    place = truncate(place, Math.max(0, len(place) - over))
    body = compose(type, place, condition, s)
  }
  return truncate(body, SMS_MAX)
}

export type Platform = 'android' | 'ios' | 'other'

/** Detects android, ios or other from a user-agent string (defaults to navigator.userAgent). */
export function detectPlatform(ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : ''): Platform {
  if (/android/i.test(ua)) return 'android'
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios'
  return 'other'
}

/**
 * sms: links. Android/other: one link for all recipients ("sms:+91a,+91b?body=...").
 * iOS cannot address several recipients reliably, so one link per recipient ("sms:+91a&body=...").
 */
export function smsHref(recipients: string[], body: string, platform: Platform = detectPlatform()): string[] {
  const enc = encodeURIComponent(body)
  const to = recipients.map((r) => r.replace(/[^\d+]/g, '')).filter(Boolean)
  if (platform === 'ios') return to.length ? to.map((r) => `sms:${r}&body=${enc}`) : [`sms:&body=${enc}`]
  return [`sms:${to.join(',')}?body=${enc}`]
}

/** Shared date/time formatting helpers (one copy of each; re-exported where older paths expect them). */

/** Local clock time as HH:MM. */
export function formatLocalClock(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Locale date-and-time formatter ("10 Dec 2026, 4:39 pm" style) for the given UI language. */
export function dateTimeFormat(lang: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(`${lang}-IN`, { dateStyle: 'medium', timeStyle: 'short' })
}

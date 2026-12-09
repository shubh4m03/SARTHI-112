// Emergency contacts. Stored only in this browser's localStorage; never sent to the
// server and never logged.

export interface Contact {
  name: string
  phone: string
}

const KEY = 'sarthi.contacts'
export const MAX_CONTACTS = 5
export const MAX_NAME = 40

/**
 * Normalise an Indian phone number.
 * Mobiles (10 digits starting 6-9, optional +91 / 91 / 0 prefix) -> "+91XXXXXXXXXX".
 * Short codes (3-4 digits starting 1, e.g. 112, 1098) and landlines with an STD code
 * starting 0 (e.g. 011-1078, 0172-2740000) -> digits only. Anything else -> null.
 */
export function normalizeIndianPhone(input: string): string | null {
  const raw = input.trim()
  if (!/^\+?[\d\s\-().]+$/.test(raw)) return null
  const digits = raw.replace(/\D/g, '')
  let mobile = digits
  if (digits.length === 12 && digits.startsWith('91')) mobile = digits.slice(2)
  else if (digits.length === 11 && digits.startsWith('0')) mobile = digits.slice(1)
  if (/^[6-9]\d{9}$/.test(mobile)) return `+91${mobile}`
  if (raw.startsWith('+')) return null
  if (/^1\d{2,3}$/.test(digits) || /^0[1-9]\d{5,9}$/.test(digits)) return digits
  return null
}

function clean(list: unknown): Contact[] {
  if (!Array.isArray(list)) return []
  const out: Contact[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const { name, phone } = item as Record<string, unknown>
    if (typeof name !== 'string' || typeof phone !== 'string') continue
    const n = name.trim().slice(0, MAX_NAME)
    const p = normalizeIndianPhone(phone)
    if (n && p) out.push({ name: n, phone: p })
  }
  return out.slice(0, MAX_CONTACTS)
}

/** Loads saved contacts from localStorage; returns [] when missing, invalid or blocked. */
export function loadContacts(): Contact[] {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? clean(JSON.parse(raw)) : []
  } catch {
    return []
  }
}

/** Saves up to 5 contacts. Throws on invalid input (too many, empty name, bad phone). */
export function saveContacts(c: Contact[]): void {
  if (c.length > MAX_CONTACTS) throw new Error('too-many')
  const valid = clean(c)
  if (valid.length !== c.length) throw new Error('invalid')
  try {
    localStorage.setItem(KEY, JSON.stringify(valid))
  } catch {
    // Storage full or blocked: contacts stay in memory for this visit only.
  }
}

/** Removes saved contacts from localStorage (no-op when storage is blocked). */
export function clearContacts(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Storage blocked: nothing to clear.
  }
}

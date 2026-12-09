import type { CardView } from './api'

// Cards this device has opened, so a shared card still opens (marked "can't re-check") offline.
// Stays on the device; never sent anywhere.

export interface SavedCard {
  id: string
  card: CardView
  /** ms epoch of the last successful network fetch. */
  verifiedAt: number
}

const KEY = 'sarthi.savedCards'
const MAX = 10

function isSaved(v: unknown): v is SavedCard {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>
  return typeof s.id === 'string' && typeof s.verifiedAt === 'number' && typeof s.card === 'object' && s.card !== null
}

// A card past its expire_at is gone on the server too, so it is never shown offline.
const expired = (s: SavedCard) => Date.parse(s.card.expire_at) <= Date.now()

function read(): SavedCard[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((v) => isSaved(v) && !expired(v)) : []
  } catch {
    return []
  }
}

function write(list: SavedCard[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    /* storage full or blocked: saving is best effort */
  }
}

/** Newest first, at most 10. */
export function listSavedCards(): SavedCard[] {
  return read()
    .sort((a, b) => b.verifiedAt - a.verifiedAt)
    .slice(0, MAX)
}

/** Returns the saved, unexpired card with this id, or null. */
export function getSavedCard(id: string): SavedCard | null {
  return read().find((s) => s.id === id) ?? null
}

/** Saves or replaces a card on the device, keeping the newest 10. */
export function saveCard(id: string, card: CardView, verifiedAt: number): void {
  const rest = read().filter((s) => s.id !== id)
  write([{ id, card, verifiedAt }, ...rest].sort((a, b) => b.verifiedAt - a.verifiedAt).slice(0, MAX))
}

/** Removes a saved card by id. */
export function removeSavedCard(id: string): void {
  const list = read()
  const rest = list.filter((s) => s.id !== id)
  if (rest.length !== list.length) write(rest)
}

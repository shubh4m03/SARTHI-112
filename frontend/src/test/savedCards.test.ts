import { describe, expect, it, vi } from 'vitest'
import { getSavedCard, listSavedCards, removeSavedCard, saveCard } from '@/lib/savedCards'
import type { CardView } from '@/lib/api'
import { makeCard as baseCard } from './fixtures'

// Saved cards past expire_at are dropped, so fixtures here always expire tomorrow.
const makeCard = (o: Partial<CardView> = {}) =>
  baseCard({ expire_at: new Date(Date.now() + 86_400_000).toISOString(), ...o })

const KEY = 'sarthi.savedCards'

describe('savedCards', () => {
  it('stores, lists newest first and removes', () => {
    saveCard('a', makeCard({ id: 'a' }), 1000)
    saveCard('b', makeCard({ id: 'b' }), 3000)
    saveCard('c', makeCard({ id: 'c' }), 2000)
    expect(listSavedCards().map((s) => s.id)).toEqual(['b', 'c', 'a'])
    expect(getSavedCard('c')).toMatchObject({ id: 'c', verifiedAt: 2000 })
    removeSavedCard('c')
    expect(getSavedCard('c')).toBeNull()
    expect(listSavedCards().map((s) => s.id)).toEqual(['b', 'a'])
  })

  it('re-saving a card replaces it and refreshes its time', () => {
    saveCard('a', makeCard({ id: 'a' }), 1000)
    saveCard('b', makeCard({ id: 'b' }), 2000)
    saveCard('a', makeCard({ id: 'a', verdict: 'OFFICIAL_CANCELLED' }), 5000)
    const list = listSavedCards()
    expect(list.map((s) => s.id)).toEqual(['a', 'b'])
    expect(list[0].card.verdict).toBe('OFFICIAL_CANCELLED')
  })

  it('keeps at most 10, dropping the oldest', () => {
    for (let i = 0; i < 12; i++) saveCard(`id${i}`, makeCard({ id: `id${i}` }), 1000 + i)
    const ids = listSavedCards().map((s) => s.id)
    expect(ids).toHaveLength(10)
    expect(ids[0]).toBe('id11')
    expect(ids).not.toContain('id0')
    expect(ids).not.toContain('id1')
  })

  it('never returns a card past its expiry', () => {
    saveCard('old', makeCard({ id: 'old', expire_at: new Date(Date.now() - 1000).toISOString() }), 1000)
    expect(getSavedCard('old')).toBeNull()
    expect(listSavedCards()).toEqual([])
  })

  it('tolerates corrupt storage', () => {
    localStorage.setItem(KEY, '{not json')
    expect(listSavedCards()).toEqual([])
    expect(getSavedCard('a')).toBeNull()
    saveCard('a', makeCard({ id: 'a' }), 1000)
    expect(getSavedCard('a')?.verifiedAt).toBe(1000)

    localStorage.setItem(KEY, JSON.stringify([null, 5, { id: 'x' }, { id: 'y', verifiedAt: 1, card: makeCard() }]))
    expect(listSavedCards().map((s) => s.id)).toEqual(['y'])

    localStorage.setItem(KEY, JSON.stringify({ not: 'an array' }))
    expect(listSavedCards()).toEqual([])
  })

  it('does not throw when storage is unavailable', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    expect(() => saveCard('a', makeCard(), 1)).not.toThrow()
    expect(listSavedCards()).toEqual([])
    expect(getSavedCard('a')).toBeNull()
    expect(() => removeSavedCard('a')).not.toThrow()
    get.mockRestore()
    set.mockRestore()
  })
})

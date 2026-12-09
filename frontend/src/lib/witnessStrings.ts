// Witness-mode strings (en / hi / pa). Kept out of the initial bundle: only the lazy
// Witness and Card pages import this file.
import { useI18n, type Lang } from '@/lib/i18n'
import { witnessEn as en, type WitnessKey } from '@/locales/en/witness'
import { witnessHi as hi } from '@/locales/hi/witness'
import { witnessPa as pa } from '@/locales/pa/witness'

type Key = WitnessKey

const TABLE: Record<Lang, Record<Key, string>> = { en, hi, pa }

export type WKey = Key

/** Witness strings for the current UI language, plus a dynamic lookup with fallback. */
export function useW() {
  const { lang } = useI18n()
  const table = TABLE[lang]
  const w = (k: Key) => table[k]
  const wk = (k: string, fallback = k) => (k in table ? table[k as Key] : fallback)
  return { w, wk, lang }
}

/** Human label for a check row: "What happened", "Bleeding", "Danger: Moving traffic"… */
export function fieldLabel(field: string, wk: (k: string, f?: string) => string): string {
  if (field.startsWith('condition:')) return wk(`cond_${field.slice(10)}`, field.slice(10))
  if (field.startsWith('hazard:')) return `${wk('dangerPrefix')}: ${wk(`cond_${field.slice(7)}`, field.slice(7))}`
  return wk(`field_${field}`, field)
}

/** Human value for a check row. Enum-like values are translated; free text stays as said. */
export function fieldValue(field: string, claim: string, wk: (k: string, f?: string) => string): string {
  if (field === 'incident_type' && claim) return wk(`type_${claim}`, claim)
  if (field.startsWith('condition:') || field.startsWith('hazard:')) return ''
  return claim
}

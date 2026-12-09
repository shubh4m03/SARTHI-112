// Offline-help strings (en / hi / pa) for the /offline page and NotifyContacts.
import { useI18n, type Lang } from '@/lib/i18n'
import { offlineEn as en, type OfflineKey } from '@/locales/en/offline'
import { offlineHi as hi } from '@/locales/hi/offline'
import { offlinePa as pa } from '@/locales/pa/offline'

/** Header link label. Kept tiny and separate: the header is in the initial bundle. */
export const OFFLINE_LINK_LABEL: Record<Lang, string> = {
  en: 'Offline help',
  hi: 'ऑफ़लाइन मदद',
  pa: 'ਆਫ਼ਲਾਈਨ ਮਦਦ',
}

type Key = OfflineKey

const TABLE: Record<Lang, Record<Key, string>> = { en, hi, pa }

/** Offline strings for the current UI language, plus a dynamic lookup with fallback. */
export function useO() {
  const { lang } = useI18n()
  const table = TABLE[lang]
  const o = (k: Key) => table[k]
  const ok = (k: string, fallback = k) => (k in table ? table[k as Key] : fallback)
  return { o, ok, lang }
}

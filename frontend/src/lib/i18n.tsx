import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { commonEn } from '@/locales/en/common'
import { commonHi } from '@/locales/hi/common'
import { commonPa } from '@/locales/pa/common'

export type Lang = 'en' | 'hi' | 'pa'
export const LANGS: { code: Lang; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिंदी' },
  { code: 'pa', label: 'ਪੰਜਾਬੀ' },
]

const STRINGS = {
  en: commonEn,
  hi: commonHi,
  pa: commonPa,
} as const

export type StringKey = keyof (typeof STRINGS)['en']

type I18n = {
  lang: Lang
  setLang: (l: Lang) => void
  t: (k: StringKey) => string
  /** Look up a dynamic key (e.g. a reason code from the API). Returns `fallback` if unknown. */
  tk: (k: string, fallback?: string) => string
}
const Ctx = createContext<I18n | null>(null)

// Noto script fonts load only when their language is picked: English visitors never fetch them.
// Each CSS file declares the script subset alone (no Latin duplicates of IBM Plex / Instrument Serif).
const SCRIPT_FONTS: Partial<Record<Lang, () => Promise<unknown>>> = {
  hi: () => import('@/styles/noto-devanagari.css'),
  pa: () => import('@/styles/noto-gurmukhi.css'),
}
const loadedFonts = new Set<Lang>()
function loadScriptFont(lang: Lang): void {
  const load = SCRIPT_FONTS[lang]
  if (!load || loadedFonts.has(lang)) return
  loadedFonts.add(lang)
  load().catch(() => loadedFonts.delete(lang)) // offline before the chunk was cached: system fonts render it
}

/** Provides the current language (persisted in localStorage) and string lookups to the tree. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('lang') : null
    return saved === 'hi' || saved === 'pa' ? saved : 'en'
  })
  useEffect(() => {
    document.documentElement.lang = lang
    localStorage.setItem('lang', lang)
    loadScriptFont(lang)
  }, [lang])
  const t = (k: StringKey) => STRINGS[lang][k]
  const tk = (k: string, fallback = '') =>
    k in STRINGS[lang] ? STRINGS[lang][k as StringKey] : fallback
  return <Ctx.Provider value={{ lang, setLang, t, tk }}>{children}</Ctx.Provider>
}

/** Returns the i18n context; throws when used outside I18nProvider. */
export function useI18n(): I18n {
  const v = useContext(Ctx)
  if (!v) throw new Error('useI18n outside provider')
  return v
}

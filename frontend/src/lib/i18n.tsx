import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export type Lang = 'en' | 'hi' | 'pa'
export const LANGS: { code: Lang; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिंदी' },
  { code: 'pa', label: 'ਪੰਜਾਬੀ' },
]

const STRINGS = {
  en: {
    call112: 'Call 112',
    call112Label: 'Call 112, emergency number',
    skip: 'Skip to main content',
    tagline: 'Verified emergency handoff',
    heroTitle: 'Check before you forward. Report what you see.',
    heroBody:
      'SARTHI-112 checks emergency messages against official alerts, and turns what you witness into a verified card for the 112 operator.',
    checkCta: 'Check a forwarded message',
    witnessCta: 'Report an emergency',
    privacy: 'Your photo and voice are processed once and not stored.',
    principle: 'Gemini understands. Evidence verifies. Rules decide. Humans act.',
    language: 'Language',
    largeText: 'Large text',
    darkMode: 'Dark mode',
    notDispatch: 'SARTHI-112 does not dispatch help. Always call 112 in an emergency.',
  },
  hi: {
    call112: '112 पर कॉल करें',
    call112Label: '112 आपातकालीन नंबर पर कॉल करें',
    skip: 'मुख्य सामग्री पर जाएँ',
    tagline: 'सत्यापित आपातकालीन हैंडऑफ़',
    heroTitle: 'फ़ॉरवर्ड करने से पहले जाँचें। जो देखें, वह बताएँ।',
    heroBody:
      'SARTHI-112 आपातकालीन संदेशों को आधिकारिक चेतावनियों से मिलाता है, और आपकी आँखों देखी जानकारी को 112 ऑपरेटर के लिए सत्यापित कार्ड में बदलता है।',
    checkCta: 'फ़ॉरवर्ड किया संदेश जाँचें',
    witnessCta: 'आपात स्थिति की सूचना दें',
    privacy: 'आपकी फ़ोटो और आवाज़ एक बार प्रोसेस होती है, सेव नहीं होती।',
    principle: 'Gemini समझता है। सबूत जाँचते हैं। नियम तय करते हैं। इंसान कदम उठाते हैं।',
    language: 'भाषा',
    largeText: 'बड़े अक्षर',
    darkMode: 'डार्क मोड',
    notDispatch: 'SARTHI-112 मदद नहीं भेजता। आपात स्थिति में हमेशा 112 पर कॉल करें।',
  },
  pa: {
    call112: '112 ਤੇ ਕਾਲ ਕਰੋ',
    call112Label: '112 ਐਮਰਜੈਂਸੀ ਨੰਬਰ ਤੇ ਕਾਲ ਕਰੋ',
    skip: 'ਮੁੱਖ ਸਮੱਗਰੀ ਤੇ ਜਾਓ',
    tagline: 'ਪ੍ਰਮਾਣਿਤ ਐਮਰਜੈਂਸੀ ਹੈਂਡਆਫ਼',
    heroTitle: 'ਅੱਗੇ ਭੇਜਣ ਤੋਂ ਪਹਿਲਾਂ ਜਾਂਚੋ। ਜੋ ਵੇਖੋ, ਉਹ ਦੱਸੋ।',
    heroBody:
      'SARTHI-112 ਐਮਰਜੈਂਸੀ ਸੁਨੇਹਿਆਂ ਨੂੰ ਸਰਕਾਰੀ ਚੇਤਾਵਨੀਆਂ ਨਾਲ ਮਿਲਾਉਂਦਾ ਹੈ, ਅਤੇ ਤੁਹਾਡੀ ਅੱਖੀਂ ਵੇਖੀ ਜਾਣਕਾਰੀ ਨੂੰ 112 ਆਪਰੇਟਰ ਲਈ ਪ੍ਰਮਾਣਿਤ ਕਾਰਡ ਵਿੱਚ ਬਦਲਦਾ ਹੈ।',
    checkCta: 'ਅੱਗੇ ਭੇਜਿਆ ਸੁਨੇਹਾ ਜਾਂਚੋ',
    witnessCta: 'ਐਮਰਜੈਂਸੀ ਦੀ ਸੂਚਨਾ ਦਿਓ',
    privacy: 'ਤੁਹਾਡੀ ਫ਼ੋਟੋ ਅਤੇ ਆਵਾਜ਼ ਇੱਕ ਵਾਰ ਪ੍ਰੋਸੈਸ ਹੁੰਦੀ ਹੈ, ਸੇਵ ਨਹੀਂ ਹੁੰਦੀ।',
    principle: 'Gemini ਸਮਝਦਾ ਹੈ। ਸਬੂਤ ਜਾਂਚਦੇ ਹਨ। ਨਿਯਮ ਫ਼ੈਸਲਾ ਕਰਦੇ ਹਨ। ਇਨਸਾਨ ਕਦਮ ਚੁੱਕਦੇ ਹਨ।',
    language: 'ਭਾਸ਼ਾ',
    largeText: 'ਵੱਡੇ ਅੱਖਰ',
    darkMode: 'ਡਾਰਕ ਮੋਡ',
    notDispatch: 'SARTHI-112 ਮਦਦ ਨਹੀਂ ਭੇਜਦਾ। ਐਮਰਜੈਂਸੀ ਵਿੱਚ ਹਮੇਸ਼ਾ 112 ਤੇ ਕਾਲ ਕਰੋ।',
  },
} as const

export type StringKey = keyof (typeof STRINGS)['en']

type I18n = { lang: Lang; setLang: (l: Lang) => void; t: (k: StringKey) => string }
const Ctx = createContext<I18n | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('lang') : null
    return saved === 'hi' || saved === 'pa' ? saved : 'en'
  })
  useEffect(() => {
    document.documentElement.lang = lang
    localStorage.setItem('lang', lang)
  }, [lang])
  const t = (k: StringKey) => STRINGS[lang][k]
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>
}

export function useI18n(): I18n {
  const v = useContext(Ctx)
  if (!v) throw new Error('useI18n outside provider')
  return v
}

import { useI18n, type Lang } from '@/lib/i18n'

const en = {
  positioning: "Information goes stale. Actions shouldn't.",
  subline:
    "SARTHI-112 turns emergency chaos into verified actions that update, expire and revoke themselves, even after they've been shared.",
  empty: 'No active verified alerts in the bulletin right now. No alert does not mean safe. If you see danger, call 112.',
  lead: 'Lead · Official',
  bulletin: 'The bulletin',
  actNow: 'Act now',
  witness: "I'm witnessing an emergency",
  witnessNote: 'Speak, type or photograph it. Get a verified handoff for 112.',
  check: 'I received a message',
  checkNote: 'Check a forward or a screenshot against official bulletins.',
  demo: 'Watch an instruction get revoked',
  demoNote: 'A live demo of an action that updates itself.',
  exampleCard: 'Example action card (simulated)',
  how: 'How a living card works',
  how1: 'Gemini reads the voice note, photo or forward and extracts claims.',
  how2: 'Rules check the claims against the official alert chain. Gemini never decides.',
  how3: 'The card re-checks on every open, so it updates, expires or is revoked even after sharing.',
  earlier: 'Earlier today',
}

type Key = keyof typeof en

const hi: Record<Key, string> = {
  positioning: 'जानकारी पुरानी हो जाती है। कार्रवाई नहीं होनी चाहिए।',
  subline:
    'SARTHI-112 आपात स्थिति की अफ़रा-तफ़री को सत्यापित कार्रवाइयों में बदलता है, जो साझा होने के बाद भी खुद अपडेट, समाप्त और रद्द होती हैं।',
  empty:
    'इस समय बुलेटिन में कोई सक्रिय सत्यापित अलर्ट नहीं है। अलर्ट न होने का मतलब सुरक्षित होना नहीं है। ख़तरा दिखे तो 112 पर कॉल करें।',
  lead: 'मुख्य समाचार · आधिकारिक',
  bulletin: 'बुलेटिन',
  actNow: 'अभी करें',
  witness: 'मैं आपात स्थिति देख रहा/रही हूँ',
  witnessNote: 'बोलें, लिखें या फ़ोटो लें। 112 के लिए सत्यापित जानकारी पाएँ।',
  check: 'मुझे एक संदेश मिला है',
  checkNote: 'फ़ॉरवर्ड या स्क्रीनशॉट को आधिकारिक बुलेटिन से मिलाएँ।',
  demo: 'देखें, निर्देश कैसे रद्द होता है',
  demoNote: 'खुद अपडेट होने वाली कार्रवाई का लाइव डेमो।',
  exampleCard: 'उदाहरण कार्रवाई कार्ड (सिम्युलेटेड)',
  how: 'जीवित कार्ड कैसे काम करता है',
  how1: 'Gemini वॉइस नोट, फ़ोटो या फ़ॉरवर्ड पढ़कर दावे निकालता है।',
  how2: 'नियम इन दावों को आधिकारिक अलर्ट शृंखला से मिलाते हैं। फ़ैसला Gemini कभी नहीं करता।',
  how3: 'कार्ड हर बार खोलने पर फिर जाँचा जाता है, इसलिए साझा होने के बाद भी वह अपडेट, समाप्त या रद्द होता है।',
  earlier: 'आज पहले',
}

const pa: Record<Key, string> = {
  positioning: 'ਜਾਣਕਾਰੀ ਪੁਰਾਣੀ ਹੋ ਜਾਂਦੀ ਹੈ। ਕਾਰਵਾਈ ਨਹੀਂ ਹੋਣੀ ਚਾਹੀਦੀ।',
  subline:
    'SARTHI-112 ਐਮਰਜੈਂਸੀ ਦੀ ਹਫੜਾ-ਦਫੜੀ ਨੂੰ ਪੁਸ਼ਟੀ ਕੀਤੀਆਂ ਕਾਰਵਾਈਆਂ ਵਿੱਚ ਬਦਲਦਾ ਹੈ, ਜੋ ਸਾਂਝੀਆਂ ਹੋਣ ਤੋਂ ਬਾਅਦ ਵੀ ਆਪ ਅੱਪਡੇਟ, ਖ਼ਤਮ ਅਤੇ ਰੱਦ ਹੁੰਦੀਆਂ ਹਨ।',
  empty:
    'ਇਸ ਵੇਲੇ ਬੁਲੇਟਿਨ ਵਿੱਚ ਕੋਈ ਸਰਗਰਮ ਪੁਸ਼ਟੀ ਕੀਤਾ ਅਲਰਟ ਨਹੀਂ ਹੈ। ਅਲਰਟ ਨਾ ਹੋਣ ਦਾ ਮਤਲਬ ਸੁਰੱਖਿਅਤ ਹੋਣਾ ਨਹੀਂ। ਖ਼ਤਰਾ ਦਿਸੇ ਤਾਂ 112 ਤੇ ਕਾਲ ਕਰੋ।',
  lead: 'ਮੁੱਖ ਖ਼ਬਰ · ਅਧਿਕਾਰਤ',
  bulletin: 'ਬੁਲੇਟਿਨ',
  actNow: 'ਹੁਣੇ ਕਰੋ',
  witness: 'ਮੈਂ ਐਮਰਜੈਂਸੀ ਵੇਖ ਰਿਹਾ/ਰਹੀ ਹਾਂ',
  witnessNote: 'ਬੋਲੋ, ਲਿਖੋ ਜਾਂ ਫ਼ੋਟੋ ਲਓ। 112 ਲਈ ਪੁਸ਼ਟੀ ਕੀਤੀ ਜਾਣਕਾਰੀ ਪਾਓ।',
  check: 'ਮੈਨੂੰ ਇੱਕ ਸੁਨੇਹਾ ਮਿਲਿਆ ਹੈ',
  checkNote: 'ਫ਼ਾਰਵਰਡ ਜਾਂ ਸਕ੍ਰੀਨਸ਼ਾਟ ਨੂੰ ਅਧਿਕਾਰਤ ਬੁਲੇਟਿਨ ਨਾਲ ਮਿਲਾਓ।',
  demo: 'ਵੇਖੋ, ਹਦਾਇਤ ਕਿਵੇਂ ਰੱਦ ਹੁੰਦੀ ਹੈ',
  demoNote: 'ਆਪ ਅੱਪਡੇਟ ਹੋਣ ਵਾਲੀ ਕਾਰਵਾਈ ਦਾ ਲਾਈਵ ਡੈਮੋ।',
  exampleCard: 'ਉਦਾਹਰਨ ਕਾਰਵਾਈ ਕਾਰਡ (ਸਿਮੂਲੇਟਡ)',
  how: 'ਜਿਉਂਦਾ ਕਾਰਡ ਕਿਵੇਂ ਕੰਮ ਕਰਦਾ ਹੈ',
  how1: 'Gemini ਵੌਇਸ ਨੋਟ, ਫ਼ੋਟੋ ਜਾਂ ਫ਼ਾਰਵਰਡ ਪੜ੍ਹ ਕੇ ਦਾਅਵੇ ਕੱਢਦਾ ਹੈ।',
  how2: 'ਨਿਯਮ ਦਾਅਵਿਆਂ ਨੂੰ ਅਧਿਕਾਰਤ ਅਲਰਟ ਲੜੀ ਨਾਲ ਮਿਲਾਉਂਦੇ ਹਨ। ਫ਼ੈਸਲਾ Gemini ਕਦੇ ਨਹੀਂ ਕਰਦਾ।',
  how3: 'ਕਾਰਡ ਹਰ ਵਾਰ ਖੋਲ੍ਹਣ ਤੇ ਮੁੜ ਜਾਂਚਿਆ ਜਾਂਦਾ ਹੈ, ਇਸ ਲਈ ਸਾਂਝਾ ਹੋਣ ਤੋਂ ਬਾਅਦ ਵੀ ਇਹ ਅੱਪਡੇਟ, ਖ਼ਤਮ ਜਾਂ ਰੱਦ ਹੁੰਦਾ ਹੈ।',
  earlier: 'ਅੱਜ ਪਹਿਲਾਂ',
}

export const HOME_STRINGS: Record<Lang, Record<Key, string>> = { en, hi, pa }

/** Home page strings for the current language. */
export function useHomeStrings() {
  const { lang } = useI18n()
  return { h: HOME_STRINGS[lang], lang }
}

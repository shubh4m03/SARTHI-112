// Check form and card ticket strings (en / hi / pa) for the Live Bulletin redesign.
// Kept out of i18n.tsx (foundation file); same shape as witnessStrings.
import { useI18n, type Lang } from '@/lib/i18n'

const en = {
  stepsLabel: 'Check steps',
  stepPaste: 'Paste or upload',
  stepReview: 'Review',
  stepResult: 'Result',
  uploadLabel: 'Or drop a photo of a printed notice, or a text file',
  uploadHint: 'Drag a file here or choose one. JPG, PNG or TXT, up to 5 MB.',
  uploadClear: 'Remove file',
  uploadPhotoNote: 'The photo stays on this phone. It is not sent or read. Type the words from the notice in the box above.',
  uploadPhotoAlt: 'Your photo of the notice',
  uploadTextFilled: 'The text from the file is in the box above. Read it before you check.',
  uploadTooBig: 'That file is too large. Choose one under 5 MB.',
  uploadUnsupported: 'Choose a photo (JPG or PNG) or a text file.',
  kindCheck: 'Message check',
  kindWitness: 'Witness report',
  cardQr: 'Scan to open this card',
  validLink: 'Card valid for',
  validEnded: 'Card link has ended',
  checkAuthority: 'AUTHORITY',
  checkArea: 'AREA',
  checkLatest: 'LATEST',
  cardSide: 'Keep and share',
}
type Key = keyof typeof en

const hi: Record<Key, string> = {
  stepsLabel: 'जाँच के चरण',
  stepPaste: 'पेस्ट या अपलोड',
  stepReview: 'जाँचें',
  stepResult: 'नतीजा',
  uploadLabel: 'या छपे नोटिस की फ़ोटो या टेक्स्ट फ़ाइल यहाँ डालें',
  uploadHint: 'फ़ाइल यहाँ खींचें या चुनें। JPG, PNG या TXT, 5 MB तक।',
  uploadClear: 'फ़ाइल हटाएँ',
  uploadPhotoNote: 'फ़ोटो इसी फ़ोन पर रहती है। इसे भेजा या पढ़ा नहीं जाता। नोटिस के शब्द ऊपर वाले बॉक्स में लिखें।',
  uploadPhotoAlt: 'नोटिस की आपकी फ़ोटो',
  uploadTextFilled: 'फ़ाइल का टेक्स्ट ऊपर वाले बॉक्स में है। जाँचने से पहले इसे पढ़ें।',
  uploadTooBig: 'यह फ़ाइल बहुत बड़ी है। 5 MB से छोटी फ़ाइल चुनें।',
  uploadUnsupported: 'फ़ोटो (JPG या PNG) या टेक्स्ट फ़ाइल चुनें।',
  kindCheck: 'संदेश जाँच',
  kindWitness: 'गवाह की रिपोर्ट',
  cardQr: 'यह कार्ड खोलने के लिए स्कैन करें',
  validLink: 'कार्ड इतनी देर मान्य',
  validEnded: 'कार्ड लिंक की अवधि खत्म',
  checkAuthority: 'प्राधिकरण',
  checkArea: 'क्षेत्र',
  checkLatest: 'ताज़ा',
  cardSide: 'रखें और शेयर करें',
}

const pa: Record<Key, string> = {
  stepsLabel: 'ਜਾਂਚ ਦੇ ਕਦਮ',
  stepPaste: 'ਪੇਸਟ ਜਾਂ ਅੱਪਲੋਡ',
  stepReview: 'ਜਾਂਚੋ',
  stepResult: 'ਨਤੀਜਾ',
  uploadLabel: 'ਜਾਂ ਛਪੇ ਨੋਟਿਸ ਦੀ ਫ਼ੋਟੋ ਜਾਂ ਟੈਕਸਟ ਫ਼ਾਈਲ ਇੱਥੇ ਪਾਓ',
  uploadHint: 'ਫ਼ਾਈਲ ਇੱਥੇ ਖਿੱਚੋ ਜਾਂ ਚੁਣੋ। JPG, PNG ਜਾਂ TXT, 5 MB ਤੱਕ।',
  uploadClear: 'ਫ਼ਾਈਲ ਹਟਾਓ',
  uploadPhotoNote: 'ਫ਼ੋਟੋ ਇਸੇ ਫ਼ੋਨ ਉੱਤੇ ਰਹਿੰਦੀ ਹੈ। ਇਹ ਭੇਜੀ ਜਾਂ ਪੜ੍ਹੀ ਨਹੀਂ ਜਾਂਦੀ। ਨੋਟਿਸ ਦੇ ਸ਼ਬਦ ਉੱਪਰ ਵਾਲੇ ਬਕਸੇ ਵਿੱਚ ਲਿਖੋ।',
  uploadPhotoAlt: 'ਨੋਟਿਸ ਦੀ ਤੁਹਾਡੀ ਫ਼ੋਟੋ',
  uploadTextFilled: 'ਫ਼ਾਈਲ ਦਾ ਟੈਕਸਟ ਉੱਪਰ ਵਾਲੇ ਬਕਸੇ ਵਿੱਚ ਹੈ। ਜਾਂਚਣ ਤੋਂ ਪਹਿਲਾਂ ਇਸਨੂੰ ਪੜ੍ਹੋ।',
  uploadTooBig: 'ਇਹ ਫ਼ਾਈਲ ਬਹੁਤ ਵੱਡੀ ਹੈ। 5 MB ਤੋਂ ਛੋਟੀ ਫ਼ਾਈਲ ਚੁਣੋ।',
  uploadUnsupported: 'ਫ਼ੋਟੋ (JPG ਜਾਂ PNG) ਜਾਂ ਟੈਕਸਟ ਫ਼ਾਈਲ ਚੁਣੋ।',
  kindCheck: 'ਸੁਨੇਹਾ ਜਾਂਚ',
  kindWitness: 'ਗਵਾਹ ਦੀ ਰਿਪੋਰਟ',
  cardQr: 'ਇਹ ਕਾਰਡ ਖੋਲ੍ਹਣ ਲਈ ਸਕੈਨ ਕਰੋ',
  validLink: 'ਕਾਰਡ ਇੰਨੀ ਦੇਰ ਵੈਧ',
  validEnded: 'ਕਾਰਡ ਲਿੰਕ ਦੀ ਮਿਆਦ ਖ਼ਤਮ',
  checkAuthority: 'ਅਥਾਰਟੀ',
  checkArea: 'ਖੇਤਰ',
  checkLatest: 'ਤਾਜ਼ਾ',
  cardSide: 'ਰੱਖੋ ਅਤੇ ਸਾਂਝਾ ਕਰੋ',
}

const TABLE: Record<Lang, Record<Key, string>> = { en, hi, pa }

export type CKey = Key
/** Card-string lookup `c` for the current language. */
export function useC() {
  const { lang } = useI18n()
  const table = TABLE[lang]
  return { c: (k: Key) => table[k], lang }
}

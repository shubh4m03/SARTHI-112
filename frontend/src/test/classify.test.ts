import { classifyIncident } from '@/lib/classify'
import { SAMPLE_REPORT } from '@/pages/Witness'

const CASES: [string, string, string][] = [
  // [description, text, expected]
  ['EN crash', 'There was a bad accident on the highway', 'ROAD_CRASH'],
  ['EN hit by', 'A man was hit by a speeding car', 'ROAD_CRASH'],
  ['Hinglish takkar', 'do gaadiyon ki takkar ho gayi', 'ROAD_CRASH'],
  ['HI टक्कर', 'ट्रक और बाइक की टक्कर हुई है', 'ROAD_CRASH'],
  ['HI दुर्घटना (suffix)', 'हाईवे पर भीषण दुर्घटनाग्रस्त बस', 'ROAD_CRASH'],
  ['PA ਹਾਦਸਾ', 'ਸੜਕ ਤੇ ਹਾਦਸਾ ਹੋ ਗਿਆ', 'ROAD_CRASH'],
  ['sample report (vehicles only)', SAMPLE_REPORT, 'ROAD_CRASH'],
  ['EN fire', 'Fire in the market, lots of smoke', 'FIRE'],
  ['Hinglish aag', 'Dukaan mein aag lagi hai', 'FIRE'],
  ['HI आग', 'घर में आग लग गई, धुआँ भर गया', 'FIRE'],
  ['PA ਅੱਗ', 'ਘਰ ਨੂੰ ਅੱਗ ਲੱਗ ਗਈ', 'FIRE'],
  ['EN flood', 'Water rising fast in our colony', 'FLOOD'],
  ['Hinglish paani bhar', 'gali mein paani bhar gaya hai', 'FLOOD'],
  ['HI बाढ़', 'गाँव में बाढ़ आ गई है', 'FLOOD'],
  ['PA ਹੜ੍ਹ', 'ਪਿੰਡ ਵਿੱਚ ਹੜ੍ਹ ਆ ਗਿਆ', 'FLOOD'],
  ['EN collapse', 'Old building fell near the station', 'BUILDING_COLLAPSE'],
  ['HI इमारत गिर', 'तीन मंज़िला इमारत गिर गई, लोग मलबा में दबे हैं', 'BUILDING_COLLAPSE'],
  ['PA ਇਮਾਰਤ ਡਿੱਗ', 'ਪੁਰਾਣੀ ਇਮਾਰਤ ਡਿੱਗ ਪਈ', 'BUILDING_COLLAPSE'],
  ['EN medical', 'My father is unconscious and not breathing', 'MEDICAL'],
  ['Hinglish behosh', 'ek aadmi behosh pada hai', 'MEDICAL'],
  ['HI बेहोश', 'बुज़ुर्ग बेहोश हो गए, सांस नहीं ले रहे', 'MEDICAL'],
  ['PA ਬੇਹੋਸ਼', 'ਬੰਦਾ ਬੇਹੋਸ਼ ਹੋ ਗਿਆ', 'MEDICAL'],
  ['EN heart attack is not violence', 'I think he is having a heart attack', 'MEDICAL'],
  ['EN electrical', 'Worker got an electric shock from a live wire', 'ELECTRICAL'],
  ['Hinglish current laga', 'bachche ko current laga', 'ELECTRICAL'],
  ['HI करंट', 'खंभे से करंट लगा', 'ELECTRICAL'],
  ['PA ਕਰੰਟ', 'ਤਾਰ ਤੋਂ ਕਰੰਟ ਲੱਗਾ', 'ELECTRICAL'],
  ['EN violence', 'A man with a knife is threatening people', 'VIOLENCE_THREAT'],
  ['Hinglish maar rahe', 'kuch log usko maar rahe hain', 'VIOLENCE_THREAT'],
  ['HI हमला', 'दुकानदार पर चाकू से हमला हुआ', 'VIOLENCE_THREAT'],
  ['PA ਹਮਲਾ', 'ਮੁੰਡੇ ਤੇ ਹਮਲਾ ਹੋਇਆ', 'VIOLENCE_THREAT'],
  // Whole words for Latin, and no vowel sign after an Indic keyword.
  ['negative: firefly', 'I saw a firefly in the garden', 'UNKNOWN'],
  ['negative: aage', 'aage jao, yahan kuch nahi hai', 'UNKNOWN'],
  ['negative: आगे', 'आगे वाले मोड़ पर रुकिए', 'UNKNOWN'],
  ['negative: ਅੱਗੇ', 'ਅੱਗੇ ਚੱਲੋ', 'UNKNOWN'],
  ['negative: empty', '   ', 'UNKNOWN'],
  // Ties (equal scores) follow the fixed priority order: FIRE before ROAD_CRASH, ROAD_CRASH before MEDICAL.
  ['tie: crash + fire', 'accident and then fire', 'FIRE'],
  ['tie: crash + unconscious', 'accident, driver unconscious', 'ROAD_CRASH'],
  // Most hits wins over priority.
  ['most hits: two medical vs one fire word', 'smoke nearby but he fainted and is not breathing', 'MEDICAL'],
  ['NFKC + case', 'ＦＩＲＥ at the mall', 'FIRE'],
]

describe('classifyIncident', () => {
  it.each(CASES)('%s', (_name, text, expected) => {
    expect(classifyIncident(text)).toBe(expected)
  })

  it('has at least 20 cases across EN, HI, Hinglish and PA', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(20)
    expect(CASES.some(([, t]) => /[ऀ-ॿ]/.test(t))).toBe(true)
    expect(CASES.some(([, t]) => /[਀-੿]/.test(t))).toBe(true)
  })
})

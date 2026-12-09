// Offline keyword classifier: the user's own words -> backend IncidentType.
// Runs only on the phone, only when the server cannot be reached. It is a guess, never a check.

export type IncidentType =
  | 'ROAD_CRASH'
  | 'FIRE'
  | 'FLOOD'
  | 'BUILDING_COLLAPSE'
  | 'MEDICAL'
  | 'ELECTRICAL'
  | 'VIOLENCE_THREAT'
  | 'OTHER'
  | 'UNKNOWN'

/**
 * Keywords per type in English, Hindi (Devanagari), Hinglish (romanised Hindi) and Punjabi (Gurmukhi).
 * Strong keywords score 2, weak context words (vehicles) score 1.
 *
 * Order is the tie-break: on equal scores the earlier type wins. Scene hazards that change what
 * bystanders must do first (fire, live current, collapse, water, violence) come before road crashes;
 * MEDICAL is last because nearly every incident has a medical side.
 */
const RULES: [IncidentType, string[], string[]][] = [
  [
    'FIRE',
    ['fire', 'on fire', 'smoke', 'burning', 'blaze', 'aag', 'dhuan', 'dhuaan', 'आग', 'धुआँ', 'धुआं', 'जल रहा', 'जल रही', 'ਅੱਗ', 'ਧੂੰਆਂ'],
    [],
  ],
  [
    'ELECTRICAL',
    ['electric shock', 'electrocuted', 'live wire', 'short circuit', 'current laga', 'current lag gaya', 'shock laga', 'करंट', 'बिजली का झटका', 'ਕਰੰਟ', 'ਬਿਜਲੀ ਦਾ ਝਟਕਾ'],
    [],
  ],
  [
    'BUILDING_COLLAPSE',
    ['collapse', 'building collapsed', 'roof collapsed', 'wall collapsed', 'building fell', 'gir gayi', 'gir gaya', 'malba', 'इमारत गिर', 'मकान गिर', 'दीवार गिर', 'मलबा', 'ਇਮਾਰਤ ਡਿੱਗ', 'ਕੰਧ ਡਿੱਗ', 'ਮਲਬਾ'],
    [],
  ],
  [
    'FLOOD',
    ['flood', 'flooded', 'flooding', 'water rising', 'baadh', 'paani bhar', 'paani badh', 'बाढ़', 'पानी भर', 'ਹੜ੍ਹ', 'ਹੜ੍ਹਾਂ', 'ਪਾਣੀ ਭਰ'],
    [],
  ],
  [
    'VIOLENCE_THREAT',
    ['knife', 'gun', 'attack', 'attacked', 'stabbed', 'maar rahe', 'maar raha', 'chaku', 'goli chali', 'goli maar', 'चाकू', 'हमला', 'गोली चली', 'गोली मार', 'मार रहे', 'ਹਮਲਾ', 'ਚਾਕੂ', 'ਗੋਲੀ ਚੱਲੀ'],
    [],
  ],
  [
    'ROAD_CRASH',
    ['accident', 'crash', 'crashed', 'collision', 'collided', 'hit by', 'run over', 'ran over', 'overturned', 'takkar', 'टक्कर', 'दुर्घटना', 'एक्सीडेंट', 'ਹਾਦਸਾ', 'ਟੱਕਰ', 'ਐਕਸੀਡੈਂਟ'],
    ['truck', 'bus', 'car', 'bike', 'scooter', 'motorcycle', 'gaadi', 'ट्रक', 'गाड़ी', 'बाइक', 'ਟਰੱਕ', 'ਗੱਡੀ'],
  ],
  [
    'MEDICAL',
    ['unconscious', 'heart attack', 'not breathing', 'fainted', 'seizure', 'chest pain', 'behosh', 'saans nahi', 'बेहोश', 'बेहोशी', 'सांस नहीं', 'साँस नहीं', 'दिल का दौरा', 'ਬੇਹੋਸ਼', 'ਬੇਹੋਸ਼ੀ', 'ਸਾਹ ਨਹੀਂ'],
    [],
  ],
]

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ')
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Latin keywords match whole words ("fire" not in "firefly"). Indic keywords match as substrings
// (so suffixes and compounds still count) unless a vowel sign follows: "आग" is not in "आगे" (ahead).
function pattern(kw: string): RegExp {
  const body = escape(kw)
  return /^[\x20-\x7e]+$/.test(kw)
    ? new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'gu')
    : new RegExp(`${body}(?!\\p{M})`, 'gu')
}

// Longest keywords first; a match is blanked out so "heart attack" does not also count as "attack".
const MATCHERS = RULES.flatMap(([type, strong, weak]) => [
  ...strong.map((k) => ({ type, weight: 2, kw: norm(k) })),
  ...weak.map((k) => ({ type, weight: 1, kw: norm(k) })),
])
  .sort((a, b) => [...b.kw].length - [...a.kw].length)
  .map((m) => ({ ...m, re: pattern(m.kw) }))

/** Classifies free text into an incident type by weighted keyword matches; UNKNOWN when nothing matches. */
export function classifyIncident(text: string): string {
  let rest = norm(text)
  const score = new Map<IncidentType, number>()
  for (const m of MATCHERS) {
    rest = rest.replace(m.re, (hit) => {
      score.set(m.type, (score.get(m.type) ?? 0) + m.weight)
      return ' '.repeat(hit.length)
    })
  }
  let best: IncidentType = 'UNKNOWN'
  let top = 0
  for (const [type] of RULES) {
    const s = score.get(type) ?? 0
    if (s > top) [best, top] = [type, s]
  }
  return best
}

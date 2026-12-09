// Curated first aid, bundled for offline use. Single source of truth: the backend's
// reviewed library (never generated). Mirrors backend/app/rules/firstaid.py.
import data from '../../../backend/app/data/firstaid.json'

type Lang = 'en' | 'hi' | 'pa'
type Card = Record<Lang, string[]>

const CARDS: Record<string, Card> = data.cards
const ATTRIBUTION: Record<Lang, string> = data.attribution

/** Card ids in the curated library, e.g. ROAD_CRASH, FIRE, ..., GENERAL. */
export const FIRST_AID_TYPES: string[] = Object.keys(CARDS)

/** Backend IncidentType values without a specific card; they get the GENERAL card. */
const GENERAL_TYPES = new Set(['MEDICAL', 'VIOLENCE_THREAT', 'OTHER', 'UNKNOWN'])

/** First-aid steps and attribution for an incident type in `lang`; null when no card applies. */
export function firstAidFor(type: string, lang: Lang): { steps: string[]; attribution: string } | null {
  const card = Object.hasOwn(CARDS, type) ? CARDS[type] : GENERAL_TYPES.has(type) ? CARDS.GENERAL : undefined
  if (!card) return null
  return { steps: card[lang] ?? card.en, attribution: ATTRIBUTION[lang] ?? ATTRIBUTION.en }
}

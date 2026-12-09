import type { Footnote, FootnoteKind } from '@/components/bulletin/Footnotes'
import type { CardView } from '@/lib/api'

const NOTE_KIND: Record<string, FootnoteKind> = {
  official_alert: 'bulletin',
  registry: 'bulletin',
  gps: 'gps',
  image: 'photo',
  text: 'transcript',
  voice: 'transcript',
}

export const noteIdFor = (field: string) => `claim-${field.replace(/[^a-z0-9_-]/gi, '-')}`

/**
 * Evidence notes, one per claim that has a source: the claim's superscript links here. The note
 * names its source (bulletin, words, GPS, photo) and shows what the card actually holds for it.
 */
export function claimNotes(card: CardView, tk: (k: string, fallback?: string) => string): Footnote[] {
  const o = card.official
  const gps = card.match_reasons.find((r) => r.startsWith('gps_inside:'))
  return card.claim_fields
    .filter((f) => f.sources.length > 0)
    .map((f) => {
      const kinds = f.sources.map((src) => NOTE_KIND[src] ?? 'other')
      const quote = typeof f.evidence.quote === 'string' && f.evidence.quote ? f.evidence.quote : null
      const kind: FootnoteKind = kinds.includes('bulletin') && o ? 'bulletin' : quote ? 'transcript' : kinds[0]
      const labels = f.sources.map((src) => tk(`source_${src}`, src)).join(' · ')
      const title =
        kind === 'bulletin' && o ? (
          <span lang="en">{o.headline}</span>
        ) : kind === 'transcript' && quote ? (
          <span lang="en">“{quote}”</span>
        ) : (
          labels
        )
      const meta =
        kind === 'bulletin' && o
          ? `${o.chain_id} · v${o.version} · ${labels}`
          : kind === 'gps' && gps
            ? `${gps.split(':')[1]} km · ${labels}`
            : labels
      return { id: noteIdFor(f.field), kind, title, meta, detail: kind === 'bulletin' && o ? <p lang="en" className="text-sm text-ink-soft">{o.sender}</p> : undefined }
    })
}

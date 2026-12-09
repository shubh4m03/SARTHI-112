import { FootnoteRef, type Footnote } from '@/components/bulletin/Footnotes'
import { highlight } from '@/components/EvidencePanel'
import type { TicketCheck } from '@/components/bulletin/Ticket'
import type { Detection, IncidentCard, Status } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { fieldLabel, fieldValue, useW } from '@/lib/witnessStrings'
import { formatCoords } from './helpers'
import { checkStamp } from './ui'

type Wk = (k: string, f?: string) => string
type W = ReturnType<typeof useW>['w']

export type Claim = {
  field: string
  /** Field name, e.g. "Incident type". */
  label: string
  /** Claimed value; empty when the field has none. */
  value: string
  /** Status of the field check; null for a source-only line (the GPS fix). */
  status: Status | null
  refs: { id: string; n: number }[]
}

/** A photo with its detection boxes drawn as 1px ink rules (box_2d is [ymin, xmin, ymax, xmax] / 1000). */
function PhotoBox({ url, boxes }: { url: string; boxes: Detection[] }) {
  return (
    <div className="relative w-fit max-w-full rounded-[2px] border-2 border-ink">
      <img src={url} alt="" className="block max-h-56 w-auto" />
      {boxes.map((d, i) => {
        const [y0, x0, y1, x1] = d.box_2d
        if (![y0, x0, y1, x1].every((v) => typeof v === 'number') || y1 <= y0 || x1 <= x0) return null
        const c = (v: number) => Math.min(100, Math.max(0, v / 10))
        return (
          <span
            key={i}
            aria-hidden="true"
            className="absolute border-2 border-ink outline outline-1 outline-white"
            style={{ top: `${c(y0)}%`, left: `${c(x0)}%`, height: `${c(y1) - c(y0)}%`, width: `${c(x1) - c(x0)}%` }}
          />
        )
      })}
    </div>
  )
}

/**
 * Footnotes for a witness card: each claim on the ticket cites its sources by number — the quote in
 * the caller's words, the box in their photo, the GPS fix, the official bulletin. Notes are built only
 * from what the card already holds; nothing new is claimed here.
 */
export function buildEvidence(
  card: IncidentCard,
  transcript: string,
  photoUrl: string | null,
  detections: Detection[],
  w: W,
  wk: Wk,
): { notes: Footnote[]; claims: Claim[] } {
  const notes: Footnote[] = []
  const keys: string[] = []
  // Same source cited twice gets one note. Ids are positional, so any script is safe in an #anchor.
  const add = (key: string, note: Omit<Footnote, 'id'>) => {
    const found = keys.indexOf(key)
    if (found >= 0) return { id: notes[found].id, n: found + 1 }
    keys.push(key)
    notes.push({ ...note, id: `wn-${keys.length}` })
    return { id: `wn-${keys.length}`, n: keys.length }
  }
  const claims: Claim[] = []
  let gpsCited = false

  for (const f of card.fields) {
    const label = fieldLabel(f.field, wk)
    const value = fieldValue(f.field, f.claim, wk)
    const refs: Claim['refs'] = []
    const ev = f.evidence
    const quote = typeof ev.quote === 'string' ? ev.quote : null
    const parts = quote ? highlight(transcript, quote) : null
    if (quote && parts) {
      refs.push(add(`q:${parts[1].toLowerCase()}`, { kind: 'transcript', title: `“${parts[1]}”`, meta: `${w('yourWords')} · ${label}` }))
    }
    const boxIdx = Array.isArray(ev.boxes) ? (ev.boxes as number[]) : []
    const boxes = boxIdx.map((i) => detections[i]).filter(Boolean)
    if (photoUrl && boxes.length) {
      refs.push(
        add(`p:${boxIdx.join(',')}`, {
          kind: 'photo',
          title: `${w('photoEvidence')}: ${boxes.map((b) => b.label).join(', ')}`,
          detail: <PhotoBox url={photoUrl} boxes={boxes} />,
          meta: boxes.map((b) => `box [${b.box_2d.join(', ')}]`).join(' · '),
        }),
      )
    }
    if (card.location && (f.field === 'location' || typeof ev.distance_m === 'number' || ev.gps)) {
      refs.push(gpsNote(card, w, add))
      gpsCited = true
    }
    if (f.field === 'official_alert') {
      refs.push(add(`b:${f.claim}`, { kind: 'bulletin', title: f.claim || w('officialSource'), meta: w('officialSource') }))
    }
    claims.push({ field: f.field, label, value, status: f.status, refs })
  }
  if (card.location && !gpsCited) {
    claims.push({ field: 'gps', label: w('gpsKey'), value: wk('source_gps'), status: null, refs: [gpsNote(card, w, add)] })
  }
  return { notes, claims }
}

type Add = (key: string, note: Omit<Footnote, 'id'>) => { id: string; n: number }

function gpsNote(card: IncidentCard, w: W, add: Add) {
  const loc = card.location!
  const href = `https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`
  return add('gps', {
    kind: 'gps',
    title: w('gpsFix'),
    meta: formatCoords(loc.lat, loc.lng, loc.accuracy_m),
    detail: (
      <a href={href} target="_blank" rel="noreferrer" className="w-fit underline underline-offset-4">
        {w('mapLink')}
      </a>
    ),
  })
}

/**
 * The ticket's checks list: one ruled row per claim, a mono key coloured by the field's status, the
 * claimed value, then superscript links to its notes. The first citation of a note carries the
 * back-link target id; repeats are plain links.
 */
export function useClaimChecks(claims: Claim[]): TicketCheck[] {
  const { t } = useI18n()
  const seen = new Set<string>()
  const first = (id: string) => !seen.has(id) && Boolean(seen.add(id))
  return claims.map((c) => ({
    key: c.label.toLocaleUpperCase('en-IN'),
    status: c.status ? checkStamp(c.status) : 'OFFLINE',
    text: (
      <span data-claim={c.field}>
        {c.value || c.label}
        {c.refs.map((r) =>
          first(r.id) ? (
            <FootnoteRef key={r.id} noteId={r.id} n={r.n} />
          ) : (
            <sup key={r.id} className="ml-0.5 font-mono text-[0.7em] font-medium">
              <a
                href={`#note-${r.id}`}
                aria-label={`${t('evidence')} ${r.n}`}
                className="inline-block min-w-[1.25em] px-0.5 text-center underline underline-offset-2"
              >
                {r.n}
              </a>
            </sup>
          ),
        )}
      </span>
    ),
  }))
}

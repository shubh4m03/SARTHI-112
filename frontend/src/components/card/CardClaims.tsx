import { FootnoteRef, footnoteNumber } from '@/components/bulletin/Footnotes'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { StatusBadge } from '@/components/Status'
import type { CardView } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { type claimNotes, noteIdFor } from './claimNotes'

/** The numbered claims section: each claimed field, its status, reason and evidence footnote. */
export function CardClaims({
  fields,
  notes,
  n,
  stale,
}: {
  fields: CardView['claim_fields']
  notes: ReturnType<typeof claimNotes>
  n: number
  stale: false | 'grayscale'
}) {
  const { t, tk } = useI18n()
  return (
    <section aria-labelledby="claims-h" className="grid content-start">
      <SectionLabel n={n} id="claims-h">
        {t('claimsTitle')}
      </SectionLabel>
      <ul className={cn('grid border-t-2 border-ink', stale)}>
        {fields.map((f) => {
          const noteId = noteIdFor(f.field)
          const ref = footnoteNumber(notes, noteId)
          return (
            <li key={f.field} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-rule py-3">
              <span lang="en" className="label-caps min-w-28 text-muted">
                {f.field}
              </span>
              <span className="text-lg font-medium">
                {f.field === 'hazard' && tk(`hazard_${f.claim}`) ? (
                  <span>{tk(`hazard_${f.claim}`)}</span>
                ) : (
                  <span lang="en">{f.claim}</span>
                )}
                {ref > 0 && <FootnoteRef noteId={noteId} n={ref} />}
              </span>
              <StatusBadge status={f.status} />
              <span lang="en" className="w-full text-sm text-muted">
                {f.reason}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

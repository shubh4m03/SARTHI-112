import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Stamp, statusStripe, type StampStatus } from './Stamp'

export type LeadStoryProps = {
  status: StampStatus
  /** Override the stamp words (e.g. "Verified · Community"). */
  stampLabel?: string
  headline: ReactNode
  /** id on the headline, for aria-labelledby on the enclosing section. */
  headingId?: string
  /** Default 2. */
  headingLevel?: 2 | 3
  /** Standfirst under the headline, 18px muted, max 60ch. */
  dek?: ReactNode
  /** Mono uppercase meta row: source (with its "Simulated" marker for seed data), validity, area. */
  meta?: readonly ReactNode[]
  children?: ReactNode
  className?: string
}

/**
 * The reference lead story: surface panel, 2px ink border, 10px status-coloured left stripe, the big
 * stamp rotated -6deg in the top-right corner (inline above the headline under 900px), serif headline
 * clamp(2.2rem, 4.6vw, 3.9rem), dek and a mono meta row.
 */
export function LeadStory({ status, stampLabel, headline, headingId, headingLevel = 2, dek, meta, children, className }: LeadStoryProps) {
  const H = headingLevel === 3 ? 'h3' : 'h2'
  return (
    <article
      data-testid="lead-story"
      data-status={status}
      className={cn('relative rounded-[2px] border-2 border-l-[10px] border-ink bg-surface px-6 pb-6 pt-[22px]', statusStripe(status), className)}
    >
      <Stamp status={status} label={stampLabel} size="lg" className="mb-2 desk:absolute desk:right-[18px] desk:top-[18px] desk:mb-0" />
      <H id={headingId} className="mb-3.5 mt-1.5 font-serif text-lead font-normal text-ink desk:pr-40">
        {headline}
      </H>
      {dek != null && <p className="max-w-[60ch] text-dek text-muted">{dek}</p>}
      {meta && meta.length > 0 && (
        <p className="mt-3.5 flex flex-wrap gap-x-[18px] gap-y-1.5 font-mono text-xs uppercase tracking-[0.04em] text-muted">
          {meta.map((m, i) => (
            <span key={i}>{m}</span>
          ))}
        </p>
      )}
      {children}
    </article>
  )
}

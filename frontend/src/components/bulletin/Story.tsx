import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Stamp, statusStripe, type StampStatus } from './Stamp'

export type StoryProps = {
  status: StampStatus
  /** Override the stamp words (e.g. "Verified · Community"). */
  stampLabel?: string
  headline: ReactNode
  /** Default 3. */
  headingLevel?: 2 | 3 | 4
  /** In-app link on the headline. */
  href?: string
  /** 15px body copy. Ignored when superseded (the "Replaced by" line takes its place). */
  body?: ReactNode
  /** Mono source line under a 1px rule: "Checked 01:18 · Unknown authority". */
  source?: ReactNode
  /** Struck-through headline in muted ink, with "Replaced by <b>{by}</b> · {at}". */
  superseded?: { by: ReactNode; at?: string }
  children?: ReactNode
  className?: string
}

/**
 * The reference secondary story: surface panel, 1.5px ink border, 8px status-coloured left stripe,
 * a stamp, serif 1.75rem headline, body and mono source line. Superseded stories strike the headline.
 */
export function Story({ status, stampLabel, headline, headingLevel = 3, href, body, source, superseded, children, className }: StoryProps) {
  const { t } = useI18n()
  const H = (`h${headingLevel}` as 'h2' | 'h3' | 'h4')
  return (
    <article
      data-testid="story"
      data-status={status}
      data-superseded={superseded ? 'true' : undefined}
      className={cn('rounded-[2px] border-[1.5px] border-l-8 border-ink bg-surface px-[18px] pb-[18px] pt-4', statusStripe(status), className)}
    >
      <Stamp status={status} label={stampLabel} />
      <H
        className={cn(
          'mb-1.5 mt-2.5 font-serif text-story font-normal',
          superseded ? 'text-muted line-through decoration-1' : 'text-ink',
        )}
      >
        {href ? (
          <Link to={href} className="no-underline hover:underline">
            {headline}
          </Link>
        ) : (
          headline
        )}
      </H>
      {superseded ? (
        <p className="mt-1.5 text-sm text-ink">
          {t('replacedBy')} <b className="font-semibold">{superseded.by}</b>
          {superseded.at && ` · ${superseded.at}`}
        </p>
      ) : (
        body != null && <p className="text-[0.9375rem] text-body">{body}</p>
      )}
      {children}
      {source != null && (
        <p className="mt-2.5 border-t border-rule pt-2 font-mono text-[0.6875rem] uppercase tracking-[0.06em] text-muted">{source}</p>
      )}
    </article>
  )
}

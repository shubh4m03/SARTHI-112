import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { formatEdition, istParts, useNow } from './time'

export type EditionLineProps = {
  /** Edition number (phase 2: approved headlines). Undefined or null: the day's issue number (day of year, IST). */
  edition?: number | null
  /** Fixed time (tests, previews). Without it the line follows the clock, updating on each minute. */
  now?: Date
  /** Left-aligned, no top rule (compact masthead). Default false: centred under a 1px ink rule. */
  compact?: boolean
  className?: string
}

const Sep = () => <span className="sr-only"> · </span>

/**
 * The reference edition line, mono 12px uppercase:
 * "● LIVE   THU 10 DEC 2026 · 01:20 IST   EDITION 0344   EVERY STATUS RE-VERIFIED ON VIEW".
 * The red dot is static (never pulses). Separators between groups are spacing, read as " · ".
 */
export function EditionLine({ edition, now, compact = false, className }: EditionLineProps) {
  const { t } = useI18n()
  const clock = useNow(60_000, now === undefined)
  const at = now ?? clock
  const { day, time } = istParts(at)
  const up = (s: string) => s.toLocaleUpperCase('en-IN')
  // Edition = approved headlines today (phase 2 passes it). Until then show "—", never an invented number.
  const number = edition != null && Number.isFinite(edition) ? edition : null
  return (
    <p
      data-testid="edition-line"
      className={cn(
        'flex flex-wrap gap-x-[22px] gap-y-1.5 font-mono text-xs uppercase tracking-[0.06em] text-ink',
        compact ? 'justify-start' : 'justify-center border-t border-ink pt-2.5',
        className,
      )}
    >
      <span>
        <span aria-hidden="true" className="mr-1.5 inline-block size-[7px] rounded-full bg-sos align-[1px]" />
        <b className="font-medium">{up(t('live'))}</b>
      </span>
      <Sep />
      <span>
        <time dateTime={at.toISOString()}>
          {day} · {time} IST
        </time>
      </span>
      <Sep />
      <span>
        {up(t('edition'))} {formatEdition(number)}
      </span>
      <Sep />
      <span className={compact ? 'max-desk:hidden' : undefined}>{up(t('reverified'))}</span>
    </p>
  )
}

import { Link } from 'react-router-dom'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { EditionLine } from './EditionLine'
import { LogoMark } from './LogoMark'

export type MastheadProps = {
  /** full: the Home broadsheet masthead. compact: one line for every other page. Default full. */
  variant?: 'full' | 'compact'
  /** Edition number for the edition line (see EditionLine). */
  edition?: number | null
  /** Fixed time for the edition line (tests, previews). */
  now?: Date
  /** Link target of the title. Default "/". */
  to?: string
  className?: string
}

/** "SARTHI-112 Live Bulletin": a link home, never a heading (each page owns its single h1). */
function Title({ to, className }: { to: string; className: string }) {
  const { t } = useI18n()
  return (
    <Link to={to} data-testid="masthead" className={cn('font-serif font-normal text-ink no-underline', className)}>
      <LogoMark className="mr-[0.18em] align-[-0.12em]" />
      SARTHI-112 <em className="italic">{t('mastTitle').replace(' ', ' ')}</em>
    </Link>
  )
}

/**
 * The reference masthead. Full: centred mono kicker, serif title clamp(3rem, 9vw, 7.5rem), edition
 * line under a 1px ink rule, closed by a 3px double ink rule. Compact: the same title at
 * clamp(1.75rem, 4vw, 2.5rem) on one line with the edition line beside it.
 */
export function Masthead({ variant = 'full', edition, now, to = '/', className }: MastheadProps) {
  const { t } = useI18n()
  if (variant === 'compact') {
    return (
      <div data-testid="masthead-block" data-variant="compact" className={cn('border-b-[3px] border-double border-ink', className)}>
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-6 pb-2.5 pt-4">
          <Title to={to} className="text-[clamp(1.75rem,4vw,2.5rem)] leading-none tracking-[-0.02em]" />
          <EditionLine compact edition={edition} now={now} />
        </div>
      </div>
    )
  }
  return (
    <div data-testid="masthead-block" data-variant="full" className={cn('border-b-[3px] border-double border-ink pb-3.5 pt-7 text-center', className)}>
      <div className="mx-auto max-w-[1240px] px-6">
        <p className="font-mono text-[0.6875rem] uppercase tracking-[0.22em] text-muted">{t('mastKicker')}</p>
        <p className="mb-3 mt-2.5 font-serif text-mast">
          <Title to={to} className="" />
        </p>
        <EditionLine edition={edition} now={now} />
      </div>
    </div>
  )
}

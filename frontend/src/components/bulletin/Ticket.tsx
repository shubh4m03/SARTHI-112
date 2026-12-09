import { QRCodeSVG } from 'qrcode.react'
import type { ReactNode } from 'react'
import { DecryptedText } from '@/components/ui/decrypted-text'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Stamp, statusText, type StampStatus } from './Stamp'
import { formatClock, useNow } from './time'

export type TicketCheck = {
  /** Mono key, e.g. "AUTHORITY", "TIME", "PLACE", "LATEST". */
  key: string
  text: ReactNode
  /** Colours the key. Default VERIFIED. */
  status?: StampStatus
}

export type TicketProps = {
  /** Mono ID, top right (e.g. "SK-7Q2M-K9TD"). Revealed once with DecryptedText unless revealId is false. */
  id: string
  status: StampStatus
  /** Override the stamp words. */
  statusLabel?: string
  /** Mono line top left. Default "ACTION CARD". */
  kicker?: ReactNode
  /** The action, in the serif face (1.5rem). */
  title: ReactNode
  /** Heading level of the title. Default 2. */
  headingLevel?: 2 | 3 | 4
  /** The reference checks list: mono status keys, one ruled row each. */
  checks?: readonly TicketCheck[]
  children?: ReactNode
  /** Validity window. With expiresAt the bar and the hh:mm:ss clock along the bottom follow the clock. */
  issuedAt?: string | Date
  expiresAt?: string | Date
  /** Encoded in the corner QR (usually the card URL). */
  qrValue?: string
  qrLabel?: string
  revealId?: boolean
  /** Glyph draw on first appearance. Default true (safety states never animate). */
  animateStamp?: boolean
  /** Accessible name of the ticket (e.g. "Example action card"). */
  label?: string
  className?: string
}

const ms = (v: string | Date | undefined) => (v === undefined ? Number.NaN : new Date(v).getTime())

/**
 * The reference ticket card: perforated left edge (radial-gradient mask) with a dashed inner rule,
 * mono "ACTION CARD" and ID row, serif title, stamp, checks list with mono status keys, and a validity
 * row (VALID, ink bar, hh:mm:ss) along the bottom. The clock is text that ticks each second; the bar
 * is a static width, never an animation.
 */
export function Ticket({
  id,
  status,
  statusLabel,
  kicker,
  title,
  headingLevel = 2,
  checks,
  children,
  issuedAt,
  expiresAt,
  qrValue,
  qrLabel,
  revealId = true,
  animateStamp = true,
  label,
  className,
}: TicketProps) {
  const { t } = useI18n()
  const end = ms(expiresAt)
  const start = ms(issuedAt)
  const hasWindow = Number.isFinite(end)
  const now = useNow(1000, hasWindow).getTime()
  const remaining = hasWindow ? end - now : 0
  const span = Number.isFinite(start) && end > start ? end - start : Number.NaN
  const fraction = hasWindow ? (Number.isFinite(span) ? Math.min(1, Math.max(0, remaining / span)) : remaining > 0 ? 1 : 0) : 1
  const Heading = (`h${headingLevel}` as 'h2' | 'h3' | 'h4')
  const up = (s: string) => s.toLocaleUpperCase('en-IN')

  return (
    <article
      data-testid="ticket"
      data-status={status}
      aria-label={label}
      className={cn('ticket-mask relative rounded-[2px] border-2 border-ink bg-surface pl-[30px] pr-[18px] pt-[18px]', className)}
    >
      <p className="flex justify-between gap-3 font-mono text-xs text-muted">
        <span>{kicker ?? up(t('actionCard'))}</span>
        {revealId ? <DecryptedText text={id} /> : <span>{id}</span>}
      </p>
      <div className={cn(qrValue && 'grid gap-4 sm:grid-cols-[1fr_auto] sm:items-start')}>
        <div className="min-w-0">
          <Heading className="my-2 font-serif text-card font-normal text-ink">{title}</Heading>
          <Stamp status={status} label={statusLabel} animate={animateStamp} />
        </div>
        {qrValue && (
          <figure className="mt-2 justify-self-start border border-ink bg-[#fbfaf6] p-2 sm:justify-self-end">
            <QRCodeSVG value={qrValue} size={96} bgColor="#fbfaf6" fgColor="#14161a" aria-hidden="true" />
            <figcaption className="sr-only">{qrLabel ?? t('qrLabel')}</figcaption>
          </figure>
        )}
      </div>
      {checks && checks.length > 0 && (
        <ul className="mt-2.5 list-none text-sm">
          {checks.map((c) => (
            <li key={c.key} className="flex items-baseline gap-2 border-t border-rule py-[5px]">
              <b className={cn('min-w-24 font-mono text-[0.6875rem] font-medium tracking-[0.08em]', statusText(c.status ?? 'VERIFIED'))}>
                {c.key}
              </b>
              <span>{c.text}</span>
            </li>
          ))}
        </ul>
      )}
      {children != null && <div className="mt-3 grid gap-3">{children}</div>}
      {hasWindow ? (
        <div className="-ml-[30px] -mr-[18px] mt-3.5 flex items-center gap-2.5 border-t border-ink py-2 pl-[30px] pr-[18px] font-mono text-xs">
          <span>{up(t('validShort'))}</span>
          <span aria-hidden="true" className="relative h-1 flex-1 bg-rule">
            <i data-testid="ticket-validity" className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${(fraction * 100).toFixed(1)}%` }} />
          </span>
          <span data-testid="ticket-countdown">
            {remaining > 0 ? (
              <>
                <span className="sr-only">{t('validFor')} </span>
                {formatClock(remaining)}
              </>
            ) : (
              t('validExpired')
            )}
          </span>
        </div>
      ) : (
        <div className="pb-[18px]" />
      )}
    </article>
  )
}

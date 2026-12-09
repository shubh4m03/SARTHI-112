import { lazy, Suspense, type ReactNode } from 'react'
import { statusStripe, statusText, type StampStatus } from '@/components/bulletin/Stamp'
import { formatClock, formatRemaining, useNow } from '@/components/bulletin/time'
import { useC } from '@/components/card/strings'
import { DecryptedText } from '@/components/ui/decrypted-text'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const QrBlock = lazy(() => import('@/components/QrBlock'))

const up = (s: string) => s.toLocaleUpperCase('en-IN')

export type CardCheck = {
  /** Mono key in the status colour ("AUTHORITY", "AREA", "LATEST"). */
  key: string
  text: ReactNode
  status: StampStatus
}

/** The reference checks list: one ruled row per check, the key in mono and the status colour. */
export function CardChecks({ checks, className }: { checks: readonly CardCheck[]; className?: string }) {
  if (checks.length === 0) return null
  return (
    <ul data-testid="card-checks" className={cn('list-none text-sm', className)}>
      {checks.map((c) => (
        <li key={c.key} className="flex items-baseline gap-2 border-t border-rule py-[5px]">
          <b className={cn('min-w-24 shrink-0 font-mono text-[0.6875rem] font-medium tracking-[0.08em]', statusText(c.status))}>
            {c.key}
          </b>
          <span className="min-w-0">{c.text}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * The reference validity row along the bottom of the ticket: VALID, an ink bar for the share of the
 * window left, and an hh:mm:ss clock that ticks each second. The bar is a static width, never an
 * animation. Screen readers get "Card valid for 4h 59m" instead of a ticking clock.
 */
function Validity({ issuedAt, expiresAt }: { issuedAt: string; expiresAt: string }) {
  const { t } = useI18n()
  const { c } = useC()
  const end = Date.parse(expiresAt)
  const start = Date.parse(issuedAt)
  const now = useNow(1000, Number.isFinite(end)).getTime()
  if (!Number.isFinite(end)) return null
  const left = Math.max(0, end - now)
  const span = Number.isFinite(start) && end > start ? end - start : Number.NaN
  const fraction = Number.isFinite(span) ? Math.min(1, left / span) : left > 0 ? 1 : 0
  return (
    <div className="flex items-center gap-2.5 border-t border-ink py-2 pl-[22px] pr-[18px] font-mono text-xs">
      <span aria-hidden="true">{up(t('validShort'))}</span>
      <span aria-hidden="true" className="relative h-1 flex-1 bg-rule">
        <i data-testid="card-validity" className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${(fraction * 100).toFixed(1)}%` }} />
      </span>
      <span data-testid="card-countdown" className="tabular-nums">
        {left > 0 ? (
          <>
            <span className="sr-only">
              {c('validLink')} {formatRemaining(left)}
            </span>
            <span aria-hidden="true">{formatClock(left)}</span>
          </>
        ) : (
          c('validEnded')
        )}
      </span>
    </div>
  )
}

/**
 * The shared card as the reference ticket, full width: perforated left edge (mask) over a
 * status-coloured 10px stripe, dashed inner rule, mono kicker and ID row (the ID revealed once),
 * the QR in the top-right corner and the validity row along the bottom. Stamp, checks and the
 * "what to do" section come in as children.
 */
export function CardTicket({
  id,
  url,
  kicker,
  status,
  issuedAt,
  expiresAt,
  revealId = true,
  className,
  children,
}: {
  id: string
  /** Encoded in the corner QR. */
  url: string
  kicker: ReactNode
  status: StampStatus | null
  issuedAt: string
  expiresAt: string
  revealId?: boolean
  className?: string
  children: ReactNode
}) {
  const { c } = useC()
  return (
    <div
      data-testid="card-ticket"
      data-status={status ?? undefined}
      className={cn(
        'ticket-mask relative rounded-[2px] border-2 border-l-[10px] border-ink bg-surface',
        statusStripe(status ?? 'OFFLINE'),
        className,
      )}
    >
      <div className="pb-[18px] pl-[22px] pr-[18px] pt-[18px] desk:pr-6">
        <p className="flex flex-wrap justify-between gap-x-3 gap-y-1 font-mono text-xs text-muted">
          <span className="uppercase">{kicker}</span>
          <span className="text-ink">{revealId ? <DecryptedText text={id} /> : id}</span>
        </p>
        <div className="mt-3 grid gap-5 sm:grid-cols-[1fr_auto] sm:items-start">
          <div className="grid min-w-0 gap-4">{children}</div>
          <div className="grid justify-items-start gap-1 sm:justify-items-end">
            <Suspense fallback={<span aria-hidden="true" className="block size-[106px] border border-ink" />}>
              <QrBlock url={url} label={c('cardQr')} size={88} decorative />
            </Suspense>
            <p aria-hidden="true" className="max-w-[106px] font-mono text-[0.625rem] uppercase tracking-[0.1em] text-muted sm:text-right">
              {c('cardQr')}
            </p>
          </div>
        </div>
      </div>
      <Validity issuedAt={issuedAt} expiresAt={expiresAt} />
    </div>
  )
}

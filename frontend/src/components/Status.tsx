import { Ban, CalendarClock, Clock, RefreshCw, SearchX, ShieldCheck, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { ClientStatus, Verdict } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

// Status is always shown as symbol + text + colour, never colour alone.
const STATUS_STYLE: Record<ClientStatus, { symbol: string; cls: string }> = {
  VERIFIED: { symbol: '✓', cls: 'text-st-verified border-st-verified' },
  CORROBORATED: { symbol: '◎', cls: 'text-st-corroborated border-st-corroborated' },
  USER_CONFIRMED: { symbol: '👤', cls: 'text-st-user border-st-user' },
  UNCONFIRMED: { symbol: '?', cls: 'text-st-unconfirmed border-st-unconfirmed' },
  CONFLICT: { symbol: '⚠', cls: 'text-st-conflict border-st-conflict' },
  MISSING: { symbol: '—', cls: 'text-st-missing border-st-missing' },
  // Client-side overlay while offline: ink on surface, so it reads at full contrast over a greyed status.
  UNVERIFIABLE_OFFLINE: { symbol: '⊘', cls: 'text-ink border-ink border-dashed' },
}

export function StatusBadge({ status }: { status: ClientStatus }) {
  const { tk } = useI18n()
  const s = STATUS_STYLE[status]
  return (
    <span
      data-testid="status-badge"
      className={cn('inline-flex items-center gap-1 rounded-full border-2 bg-surface px-2.5 py-0.5 text-sm font-semibold', s.cls)}
    >
      <span aria-hidden="true">{s.symbol}</span>
      {tk(`status_${status}`, status)}
    </span>
  )
}

const VERDICT_STYLE: Record<Verdict, { Icon: LucideIcon; cls: string }> = {
  OFFICIAL_ACTIVE: { Icon: ShieldCheck, cls: 'text-st-verified border-st-verified' },
  OFFICIAL_UPDATED: { Icon: RefreshCw, cls: 'text-st-user border-st-user' },
  OFFICIAL_CANCELLED: { Icon: Ban, cls: 'text-st-cancelled border-st-cancelled' },
  OFFICIAL_EXPIRED: { Icon: Clock, cls: 'text-st-missing border-st-missing' },
  OFFICIAL_UPCOMING: { Icon: CalendarClock, cls: 'text-st-corroborated border-st-corroborated' },
  NO_OFFICIAL_MATCH: { Icon: SearchX, cls: 'text-st-unconfirmed border-st-unconfirmed' },
  CANNOT_CHECK: { Icon: TriangleAlert, cls: 'text-st-missing border-st-missing' },
}

/** The big rubber-stamp verdict on the certificate. Static: no animation on verdicts. */
export function VerdictStamp({ verdict, className }: { verdict: Verdict; className?: string }) {
  const { tk } = useI18n()
  const { Icon, cls } = VERDICT_STYLE[verdict]
  return (
    <p
      data-testid="verdict-stamp"
      className={cn(
        'inline-flex items-center gap-2 rounded-xl border-4 border-double bg-surface px-4 py-2 font-serif text-2xl font-bold uppercase tracking-wide',
        cls,
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-7 shrink-0" />
      {tk(`verdict_${verdict}`, verdict)}
    </p>
  )
}

/** Inline SVG seal for the certificate header. Decorative. */
export function Seal({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn('size-14 text-seal', className)}>
      <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="2 3" />
      <path d="M32 14l12 5v8c0 8-5 14-12 16-7-2-12-8-12-16v-8z" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M26 31l4 4 8-8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

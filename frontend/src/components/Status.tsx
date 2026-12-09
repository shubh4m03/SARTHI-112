import { Ban, CalendarClock, Clock, RefreshCw, SearchX, ShieldCheck, TriangleAlert, type LucideIcon } from 'lucide-react'
import { StampGlyph, type StampStatus } from '@/components/bulletin/Stamp'
import type { ClientStatus, Verdict } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

// Status is always shown as glyph + text + colour, never colour alone. Glyphs are SVG, never emoji.
type BadgeGlyph = 'check' | 'double' | 'person' | 'question' | 'alert' | 'dash' | 'offline'
const STATUS_STYLE: Record<ClientStatus, { glyph: BadgeGlyph; stamp?: StampStatus; cls: string }> = {
  VERIFIED: { glyph: 'check', stamp: 'VERIFIED', cls: 'text-st-verified border-st-verified' },
  CORROBORATED: { glyph: 'double', stamp: 'CORROBORATED', cls: 'text-st-corroborated border-st-corroborated' },
  USER_CONFIRMED: { glyph: 'person', cls: 'text-st-corroborated border-st-corroborated' },
  UNCONFIRMED: { glyph: 'question', stamp: 'UNCONFIRMED', cls: 'text-st-unconfirmed border-st-unconfirmed' },
  CONFLICT: { glyph: 'alert', stamp: 'CONFLICT', cls: 'text-st-conflict border-st-conflict' },
  MISSING: { glyph: 'dash', cls: 'text-st-neutral border-st-neutral border-dotted' },
  // Client-side overlay while offline: ink on surface, so it reads at full contrast over a greyed status.
  UNVERIFIABLE_OFFLINE: { glyph: 'offline', stamp: 'OFFLINE', cls: 'text-ink border-ink border-dashed' },
}

function PersonGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[1.1em] shrink-0">
      <path d="M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM4 21c0-4.5 3.6-7 8-7s8 2.5 8 7" fill="none" stroke="currentColor" strokeWidth="2.25" />
    </svg>
  )
}

function MissingGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-[1.1em] shrink-0">
      <path d="M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.25" />
    </svg>
  )
}

/** Small ruled status mark for evidence rows. Static. */
export function StatusBadge({ status }: { status: ClientStatus }) {
  const { tk } = useI18n()
  const s = STATUS_STYLE[status]
  return (
    <span
      data-testid="status-badge"
      data-status={status}
      data-glyph={s.glyph}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[2px] border bg-surface px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.08em]',
        s.cls,
      )}
    >
      {s.stamp ? <StampGlyph status={s.stamp} /> : s.glyph === 'person' ? <PersonGlyph /> : <MissingGlyph />}
      {tk(`status_${status}`, status)}
    </span>
  )
}

const VERDICT_STYLE: Record<Verdict, { Icon: LucideIcon; cls: string }> = {
  OFFICIAL_ACTIVE: { Icon: ShieldCheck, cls: 'text-st-verified border-st-verified' },
  OFFICIAL_UPDATED: { Icon: RefreshCw, cls: 'text-st-corroborated border-st-corroborated' },
  OFFICIAL_CANCELLED: { Icon: Ban, cls: 'text-st-revoked border-st-revoked' },
  OFFICIAL_EXPIRED: { Icon: Clock, cls: 'text-st-revoked border-st-revoked' },
  OFFICIAL_UPCOMING: { Icon: CalendarClock, cls: 'text-st-corroborated border-st-corroborated' },
  NO_OFFICIAL_MATCH: { Icon: SearchX, cls: 'text-st-unconfirmed border-st-unconfirmed' },
  CANNOT_CHECK: { Icon: TriangleAlert, cls: 'text-st-neutral border-st-neutral' },
}

/** The big rubber-stamp verdict on the card: double rule, tilted, uppercase. Static (no draw on verdicts). */
export function VerdictStamp({ verdict, className }: { verdict: Verdict; className?: string }) {
  const { tk } = useI18n()
  const { Icon, cls } = VERDICT_STYLE[verdict]
  return (
    <p
      data-testid="verdict-stamp"
      data-verdict={verdict}
      className={cn(
        'inline-flex -rotate-2 items-center gap-2.5 rounded-[2px] border-4 border-double bg-surface px-4 py-2 font-sans text-xl font-semibold uppercase tracking-[0.12em]',
        cls,
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-6 shrink-0" />
      {tk(`verdict_${verdict}`, verdict)}
    </p>
  )
}

/** Inline SVG seal for the card header: a ruled roundel. Decorative. */
export function Seal({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn('size-14 text-ink', className)}>
      <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="32" cy="32" r="25" fill="none" stroke="currentColor" strokeWidth="0.75" />
      <path d="M32 15l12 5v8c0 8-5 14-12 16-7-2-12-8-12-16v-8z" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M26 31l4 4 8-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
    </svg>
  )
}

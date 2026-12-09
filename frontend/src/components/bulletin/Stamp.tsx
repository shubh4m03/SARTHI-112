import { useI18n } from '@/lib/i18n'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'

export type StampStatus =
  | 'VERIFIED'
  | 'CORROBORATED'
  | 'UNCONFIRMED'
  | 'SUPERSEDED'
  | 'REVOKED'
  | 'EXPIRED'
  | 'CONFLICT'
  | 'NEEDS_REVIEW'
  | 'OFFLINE'

type Glyph = 'check' | 'double' | 'question' | 'arrow' | 'cross' | 'clock' | 'alert' | 'eye' | 'offline'

type StatusStyle = {
  /** Text colour of the stamp, ticker tag and check key. */
  cls: string
  /** Left stripe colour of stories, the lead and cards (border-l-*). */
  stripe: string
  glyph: Glyph
  dashed?: boolean
  /** Safety states never animate: they appear at once. */
  still?: boolean
}

/** Colour is never the only signal: every stamp has its own glyph and its own words. */
export const STAMP_STYLE: Record<StampStatus, StatusStyle> = {
  VERIFIED: { cls: 'text-st-verified', stripe: 'border-l-st-verified', glyph: 'check' },
  CORROBORATED: { cls: 'text-st-corroborated', stripe: 'border-l-st-corroborated', glyph: 'double' },
  UNCONFIRMED: { cls: 'text-st-unconfirmed', stripe: 'border-l-st-unconfirmed', glyph: 'question' },
  // The reference prints superseded orders in the revoked red: the old order must not be followed.
  SUPERSEDED: { cls: 'text-st-revoked', stripe: 'border-l-st-revoked', glyph: 'arrow', still: true },
  REVOKED: { cls: 'text-st-revoked', stripe: 'border-l-st-revoked', glyph: 'cross', still: true },
  EXPIRED: { cls: 'text-st-revoked', stripe: 'border-l-st-revoked', glyph: 'clock', still: true },
  CONFLICT: { cls: 'text-st-conflict', stripe: 'border-l-st-conflict', glyph: 'alert', still: true },
  NEEDS_REVIEW: { cls: 'text-st-unconfirmed', stripe: 'border-l-st-unconfirmed', glyph: 'eye', still: true },
  OFFLINE: { cls: 'text-st-neutral', stripe: 'border-l-st-neutral', glyph: 'offline', dashed: true, still: true },
}

/** Status text colour class (ticker tags, check keys). */
export const statusText = (status: StampStatus): string => STAMP_STYLE[status].cls
/** Status left-stripe colour class: pair with a border-l width (8px stories, 10px lead). */
export const statusStripe = (status: StampStatus): string => STAMP_STYLE[status].stripe

const GLYPHS: Record<Glyph, string> = {
  check: 'M5 12l5 5 9-10',
  double: 'M2 12.5l4.5 4.5L15 8.5M9 14.5l2.5 2.5L22 6.5',
  question: 'M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.2-1.5 2.3M12 18.5v.5',
  arrow: 'M4 12h15M13 6l6 6-6 6',
  cross: 'M5.5 5.5l13 13M18.5 5.5l-13 13',
  clock: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17zM12 7.5V12l3 2',
  alert: 'M12 3.5L21.5 20H2.5zM12 10v4.5M12 17v.5',
  eye: 'M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z',
  offline: 'M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0M3 3l18 18',
}

/** Decorative glyph for a stamp status; `draw` animates the stroke. */
export function StampGlyph({ status, className, draw = false }: { status: StampStatus; className?: string; draw?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn('size-[1em] shrink-0', className)}>
      <path
        d={GLYPHS[STAMP_STYLE[status].glyph]}
        pathLength={1}
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="square"
        strokeLinejoin="miter"
        className={draw ? 'stamp-draw' : undefined}
      />
    </svg>
  )
}

export type StampProps = {
  status: StampStatus
  /** Override the words (they default to the translated status). The words are always visible text. */
  label?: string
  /** xs: ticker-sized; sm: compact; md: the reference stamp (12px); lg: the lead's big stamp (15px, -6deg). */
  size?: 'xs' | 'sm' | 'md' | 'lg'
  /** Rubber-stamp tilt (-2deg, -6deg for lg). Static: rotation is never animated. Default true. */
  tilt?: boolean
  /** Draw the glyph once on first appearance (never for safety states or under reduced motion). Default true. */
  animate?: boolean
  className?: string
}

const SIZE = {
  xs: 'gap-1 border px-1.5 py-0.5 text-[0.625rem] tracking-[0.1em]',
  sm: 'gap-1.5 border-[1.5px] px-2 py-[3px] text-[0.6875rem] tracking-[0.12em]',
  md: 'gap-1.5 border-[1.5px] px-[9px] py-1 text-xs tracking-[0.14em]',
  lg: 'gap-2 border-2 px-3 py-[7px] text-[0.9375rem] tracking-[0.14em]',
} as const

/**
 * The reference rubber stamp: mono uppercase words in the status colour inside a 1.5px frame of the
 * same colour on surface, 2px corners, rotated -2deg (lg: -6deg). The SVG glyph strokes itself in
 * once; revocation, expiry, supersession, conflict, review and offline stamps are always static.
 */
export function Stamp({ status, label, size = 'md', tilt = true, animate = true, className }: StampProps) {
  const { tk } = useI18n()
  const reduced = useReducedMotion()
  const style = STAMP_STYLE[status]
  const draw = animate && !style.still && !reduced
  const words = label ?? tk(`stamp_${status}`, status.replace('_', ' '))
  return (
    <span
      data-testid="stamp"
      data-status={status}
      data-animated={draw || undefined}
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-[2px] border-current bg-surface font-mono font-medium uppercase leading-none',
        SIZE[size],
        style.dashed && 'border-dashed',
        tilt && (size === 'lg' ? '-rotate-6' : '-rotate-2'),
        style.cls,
        className,
      )}
    >
      <StampGlyph status={status} draw={draw} />
      <span>{words}</span>
    </span>
  )
}

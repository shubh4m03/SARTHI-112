import type { ReactNode, Ref } from 'react'
import { statusStripe, type StampStatus } from '@/components/bulletin/Stamp'
import type { Status } from '@/lib/api'
import { cn } from '@/lib/utils'

/**
 * Local Live Bulletin pieces for the Witness and Check pages (design/home-reference.html).
 * Kept here rather than in components/bulletin so the shared primitives stay untouched.
 */

/** Reference panel: 2px ink border, surface fill, 2px radius. With `status`, an 8px status-coloured left stripe. */
export function Panel({
  status,
  dashed = false,
  className,
  children,
}: {
  status?: StampStatus
  dashed?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div
      data-panel-status={status}
      className={cn(
        'rounded-[2px] border-2 border-ink bg-surface p-[18px]',
        dashed && 'border-dashed',
        status && cn('border-l-8', statusStripe(status)),
        className,
      )}
    >
      {children}
    </div>
  )
}

/** Primary action: inverted ink, 2px ink border, 2px radius (pair with Button's default variant). */
export const PRIMARY = 'border-2 border-ink'
/** Secondary action: 2px ink outline on surface. */
export const OUTLINE = 'border-2 border-ink bg-surface'

/**
 * Numbered section heading in the reference label voice ("01 WHAT'S HAPPENING"): mono 11px, tracked,
 * number in ink, over a 1px ink rule. Focusable (tabIndex -1) so step moves can land on it.
 */
export function StepHeading({
  n,
  id,
  headingRef,
  as: Tag = 'h2',
  className,
  children,
}: {
  n: number | string
  id: string
  headingRef?: Ref<HTMLHeadingElement>
  as?: 'h2' | 'h3'
  className?: string
  children: ReactNode
}) {
  const num = typeof n === 'number' ? String(n).padStart(2, '0') : n
  return (
    <Tag
      id={id}
      ref={headingRef}
      tabIndex={-1}
      className={cn('label-caps flex items-baseline gap-2.5 border-t border-ink pt-2 text-muted outline-none', className)}
    >
      <span className="text-ink">{num}</span>
      <span>{children}</span>
    </Tag>
  )
}

/** A field check's status as a stamp status (for stripes and ticket keys). A caller's own word is not verification. */
export function checkStamp(status: Status): StampStatus {
  switch (status) {
    case 'VERIFIED':
      return 'VERIFIED'
    case 'CORROBORATED':
      return 'CORROBORATED'
    case 'CONFLICT':
      return 'CONFLICT'
    case 'MISSING':
      return 'OFFLINE'
    default:
      return 'UNCONFIRMED'
  }
}

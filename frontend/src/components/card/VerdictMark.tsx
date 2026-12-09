import { Stamp, type StampStatus } from '@/components/bulletin/Stamp'
import type { Verdict } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export const CONTRADICTS = 'contradicts_active_alert'

/** Verdict to rubber stamp. The stamp words are always the verdict's own words. */
export const VERDICT_STAMP: Record<Verdict, StampStatus> = {
  OFFICIAL_ACTIVE: 'VERIFIED',
  OFFICIAL_UPDATED: 'VERIFIED',
  OFFICIAL_CANCELLED: 'REVOKED',
  OFFICIAL_EXPIRED: 'EXPIRED',
  OFFICIAL_UPCOMING: 'CORROBORATED',
  NO_OFFICIAL_MATCH: 'UNCONFIRMED',
  CANNOT_CHECK: 'NEEDS_REVIEW',
}

/**
 * The verdict as a tilted rubber stamp (SVG frame + glyph + words). The wrapper carries the test id
 * and the revocation / offline classes (stamp-slam, grayscale); revoked and expired never draw.
 */
export function VerdictMark({ verdict, className }: { verdict: Verdict; className?: string }) {
  const { tk } = useI18n()
  return (
    <div data-testid="verdict-stamp" data-verdict={verdict} className={cn('inline-block', className)}>
      <Stamp status={VERDICT_STAMP[verdict]} label={tk(`verdict_${verdict}`, verdict)} size="lg" />
    </div>
  )
}

import { MapPin } from 'lucide-react'
import type { RefObject } from 'react'
import { StampGlyph } from '@/components/bulletin/Stamp'
import { useC } from '@/components/card/strings'
import type { GeoState } from '@/components/check/shared'
import { Button } from '@/components/ui/button'
import { OUTLINE, Panel, PRIMARY, StepHeading } from '@/components/witness/ui'
import { useI18n, type StringKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type Props = {
  geo: GeoState
  onAskLocation: () => void
  error: StringKey | null
  errorRef: RefObject<HTMLParagraphElement | null>
  /** True while the message box is empty (after trimming). */
  submitDisabled: boolean
}

/** 02 Review: optional location, the error line and the submit button. */
export function ReviewSection({ geo, onAskLocation, error, errorRef, submitDisabled }: Props) {
  const { t } = useI18n()
  const { c } = useC()
  return (
    <section aria-labelledby="check-review-h" className="grid gap-3.5">
      <StepHeading n={2} id="check-review-h">
        {c('stepReview')}
      </StepHeading>
      <Panel className="grid gap-4">
        <p id="loc-explain" className="text-[15px] text-body">
          {t('locationExplain')}
        </p>
        <div>
          <Button
            variant="outline"
            className={OUTLINE}
            onClick={onAskLocation}
            aria-describedby="loc-explain"
            disabled={geo.kind === 'asking'}
          >
            <MapPin aria-hidden="true" className="size-5" />
            {t('useLocation')}
          </Button>
        </div>
        <output className="block font-mono text-xs uppercase tracking-[0.04em] text-muted">
          {geo.kind === 'ok' && `${t('locationOk')} ${geo.geo.accuracy_m} m.`}
          {geo.kind === 'denied' && t('locationDenied')}
        </output>

        {error && (
          <p
            ref={errorRef}
            tabIndex={-1}
            role="alert"
            className="flex items-start gap-2 rounded-[2px] border-2 border-ink border-l-8 border-l-st-conflict bg-surface p-4 font-semibold text-ink"
          >
            <StampGlyph status="CONFLICT" className="mt-1 text-st-conflict" />
            {t(error)}
          </p>
        )}

        <Button type="submit" size="lg" disabled={submitDisabled} className={cn('min-h-14 w-full text-lg', PRIMARY)}>
          {t('submitCheck')}
        </Button>
      </Panel>
    </section>
  )
}

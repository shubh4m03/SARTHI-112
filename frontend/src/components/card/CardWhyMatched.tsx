import { SectionLabel } from '@/components/bulletin/SectionLabel'
import type { CardView } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { MatchReason } from './MatchReason'

/** The numbered "Why matched" section: one row per match reason code. */
export function CardWhyMatched({ reasons, n }: { reasons: CardView['match_reasons']; n: number }) {
  const { t } = useI18n()
  return (
    <section aria-labelledby="why-h" className="grid content-start">
      <SectionLabel n={n} id="why-h">
        {t('whyMatched')}
      </SectionLabel>
      <ul className="grid border-t-2 border-ink">
        {reasons.map((r) => (
          <MatchReason key={r} code={r} />
        ))}
      </ul>
    </section>
  )
}

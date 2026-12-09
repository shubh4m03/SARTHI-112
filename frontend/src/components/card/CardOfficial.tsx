import { useState } from 'react'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { statusStripe, type StampStatus } from '@/components/bulletin/Stamp'
import type { OfficialView } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { History } from './CardHistory'
import { useDate } from './useDate'

export function Official({ o, n, status }: { o: OfficialView; n: number; status: StampStatus }) {
  const { t } = useI18n()
  const date = useDate()
  const reduced = useReducedMotion()
  const [firstHeadline] = useState(o.headline)
  // A replaced headline slides in (keyed, so each new text remounts). The first one never moves.
  const swapped = !reduced && o.headline !== firstHeadline
  return (
    <section aria-labelledby="official-h" className="grid content-start">
      <SectionLabel n={n} id="official-h">
        {t('officialSays')}
      </SectionLabel>
      {/* The reference lead: 2px ink panel, 10px status stripe on the left. */}
      <div className={cn('grid gap-4 rounded-[2px] border-2 border-l-[10px] border-ink bg-surface px-6 pb-6 pt-[22px]', statusStripe(status))}>
      {o.demo_sample && (
        <p className="justify-self-start rounded-[2px] border border-dashed border-ink px-2.5 py-1 font-mono text-xs uppercase tracking-[0.06em] text-ink">
          {t('demoSample')}
        </p>
      )}
      {/* Official words are published in English: mark them so screen readers use an English voice. */}
      <p
        key={o.headline}
        lang="en"
        data-testid="official-headline"
        className={cn('font-serif text-lead', swapped && 'headline-swap')}
      >
        {o.headline}
      </p>
      {o.description && (
        <p lang="en" className="max-w-[60ch] text-dek text-muted">
          {o.description}
        </p>
      )}
      {o.instruction && (
        <figure className="grid gap-1 border-l-2 border-ink pl-4">
          <figcaption className="label-caps text-muted">{t('officialInstruction')}</figcaption>
          <blockquote lang="en" className="font-serif text-story text-ink">
            “{o.instruction}”
          </blockquote>
        </figure>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 border-t border-rule text-[0.9375rem]">
        <dt className="label-caps border-b border-rule py-2 text-ink-soft">{t('issuedBy')}</dt>
        <dd lang="en" className="border-b border-rule py-2">
          {o.sender}
        </dd>
        <dt className="label-caps border-b border-rule py-2 text-ink-soft">{t('area')}</dt>
        <dd lang="en" className="border-b border-rule py-2">
          {o.area_desc}
        </dd>
        <dt className="label-caps border-b border-rule py-2 text-ink-soft">{t('severity')}</dt>
        <dd lang="en" className="border-b border-rule py-2">
          {o.severity}
        </dd>
        <dt className="label-caps py-2 text-ink-soft">{t('expires')}</dt>
        <dd className="py-2 font-mono text-sm">{date(o.expires)}</dd>
      </dl>
      </div>
      <div className="mt-8">
        <History o={o} />
      </div>
    </section>
  )
}

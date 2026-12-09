import { useState } from 'react'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { EvidenceGraph } from '@/components/EvidenceGraph'
import { Button } from '@/components/ui/button'
import type { OfficialView } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { useDate } from './useDate'

export function History({ o }: { o: OfficialView }) {
  const { t, tk } = useI18n()
  const date = useDate()
  // The list is the record and the default. The graph is a decorative companion: always beside
  // the list on wide screens, opt-in on narrow ones, and the list never hides.
  const [view, setView] = useState<'list' | 'graph'>('list')
  return (
    <section aria-labelledby="history-h" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionLabel as="h3" id="history-h" rule={false}>
          {t('history')}
        </SectionLabel>
        <fieldset className="flex gap-1 desk:hidden">
          <legend className="sr-only">{t('historyView')}</legend>
          {(['list', 'graph'] as const).map((v) => (
            <Button key={v} variant={view === v ? 'primary' : 'outline'} aria-pressed={view === v} onClick={() => setView(v)}>
              {v === 'list' ? t('viewList') : t('viewGraph')}
            </Button>
          ))}
        </fieldset>
      </div>
      <div className="grid gap-4 desk:grid-cols-[1fr_auto] desk:items-start">
        <ol className="grid border-l-2 border-ink" data-testid="history">
          {o.history.map((h) => (
            <li key={h.identifier} className={cn('border-b border-rule py-2 pl-4', !h.valid && 'text-ink-soft line-through')}>
              <span className="label-caps">{tk(`msg_${h.msg_type}`, h.msg_type)}</span>
              {' · '}
              <time dateTime={h.sent} className="font-mono text-sm">
                {date(h.sent)}
              </time>
              <span className="block font-mono text-xs text-muted">{h.identifier}</span>
              <span lang="en">{h.headline}</span>
              {!h.valid && <span className="sr-only"> ({t('invalidMsg')})</span>}
            </li>
          ))}
        </ol>
        <div data-view={view} className={cn('desk:block', view === 'graph' ? 'block' : 'hidden')}>
          <EvidenceGraph history={o.history} />
        </div>
      </div>
    </section>
  )
}

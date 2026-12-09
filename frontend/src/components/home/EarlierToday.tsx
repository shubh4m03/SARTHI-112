import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { Stamp } from '@/components/bulletin/Stamp'
import { cn } from '@/lib/utils'
import type { HeadlineView } from '@/lib/api'
import { useHomeStrings } from './homeStrings'
import { capText, headlineClock, kindLabel } from './liveHeadlines'

/** "05 Earlier today": expired headlines from today's edition, newest first, each with its stamp. */
export function EarlierToday({ items, className }: { items: readonly HeadlineView[]; className?: string }) {
  const { h } = useHomeStrings()
  if (items.length === 0) return null
  return (
    <section aria-labelledby="earlier-today-h" data-testid="earlier-today" className={cn('border-t border-rule pt-4', className)}>
      <SectionLabel n={5} id="earlier-today-h">
        {h.earlier}
      </SectionLabel>
      <ul className="mt-2 grid gap-2" lang="en">
        {items.slice(0, 10).map((h) => (
          <li key={h.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-rule pb-2 text-sm">
            <Stamp status={h.status} size="xs" animate={false} tilt={false} />
            <span className="text-ink">{capText(h.title, 120)}</span>
            <span className="font-mono text-xs uppercase text-muted">
              {[kindLabel(h), capText(h.authority_label, 80), headlineClock(h.approved_at) ?? ''].filter(Boolean).join(' · ')}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

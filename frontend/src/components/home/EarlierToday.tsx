import { Stamp } from '@/components/bulletin/Stamp'
import type { HeadlineView } from '@/lib/api'
import { capText, headlineClock, kindLabel } from './liveHeadlines'

/** "Earlier today": expired headlines from today's edition, newest first, each with its stamp. */
export function EarlierToday({ items }: { items: readonly HeadlineView[] }) {
  if (items.length === 0) return null
  return (
    <section aria-labelledby="earlier-today-h" data-testid="earlier-today" className="mt-8 border-t border-rule pt-4">
      <h2 id="earlier-today-h" className="label-caps text-muted">
        Earlier today
      </h2>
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

import { TriangleAlert } from 'lucide-react'
import { FieldRows } from '@/components/incident/FieldRows'
import { ScriptPanel } from '@/components/incident/ScriptPanel'
import type { FirstAid, IncidentCard, Priority } from '@/lib/api'
import { dateTimeFormat } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useW } from '@/lib/witnessStrings'

export { FieldRows } from '@/components/incident/FieldRows'
export { pickVoice, ScriptPanel } from '@/components/incident/ScriptPanel'

// Priority glyphs are SVG bars (three, two, one), never typed symbols: shape + words + colour.
const PRIORITY_STYLE: Record<Priority, { bars: number; cls: string }> = {
  CRITICAL: { bars: 3, cls: 'border-st-conflict text-st-conflict' },
  HIGH: { bars: 2, cls: 'border-st-unconfirmed text-st-unconfirmed' },
  MEDIUM: { bars: 1, cls: 'border-st-neutral text-st-neutral' },
}

function PriorityGlyph({ bars }: { bars: number }) {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true" className="size-[1.1em] shrink-0">
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x={1 + i * 6}
          y={12 - i * 5}
          width="4"
          height={5 + i * 5}
          fill={i < bars ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1"
        />
      ))}
    </svg>
  )
}

/** Priority shown as a ruled tag: bar glyph + text + colour. */
export function PriorityChip({ priority }: { priority: Priority }) {
  const { w, wk } = useW()
  const s = PRIORITY_STYLE[priority]
  return (
    <p
      data-testid="priority-chip"
      data-priority={priority}
      className={cn('inline-flex items-center gap-2 rounded-[2px] border-2 bg-surface px-3 py-1 text-sm font-semibold uppercase tracking-[0.08em]', s.cls)}
    >
      <PriorityGlyph bars={s.bars} />
      {w('priority')}: {wk(`priority_${priority}`, priority)}
    </p>
  )
}

/** Numbered first-aid steps for the incident, in the current language. */
export function FirstAidCard({ aid }: { aid: FirstAid }) {
  const { w, lang } = useW()
  return (
    <section aria-labelledby="aid-h" className="grid gap-2 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
      <h2 id="aid-h" className="font-serif text-act font-normal text-ink">
        {w('firstAid')}
      </h2>
      <ol className="list-decimal border-t border-ink pl-7 text-[15px] text-body marker:font-mono marker:text-xs marker:text-muted" lang={lang}>
        {aid.steps[lang].map((s) => (
          <li key={s} className="border-b border-rule py-[7px] pl-1">
            {s}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted" lang={lang}>
        {aid.attribution[lang]}
      </p>
    </section>
  )
}

const ALERT_WARNINGS = new Set(['suspicious_text_ignored', 'analysis_failed'])

/** Warnings: suspicious/failure notes are alerts; the rest are plain notes. */
export function Warnings({ codes }: { codes: string[] }) {
  const { w, wk } = useW()
  if (codes.length === 0) return null
  const alerts = codes.filter((c) => ALERT_WARNINGS.has(c))
  const notes = codes.filter((c) => !ALERT_WARNINGS.has(c))
  return (
    <section aria-labelledby="warn-h" className="grid gap-2">
      <h2 id="warn-h" className="label-caps border-t border-ink pt-2 text-muted">
        {w('warnings')}
      </h2>
      {alerts.map((c) => (
        <p
          key={c}
          role="alert"
          className="flex items-start gap-2 rounded-[2px] border-2 border-ink border-l-8 border-l-st-conflict bg-surface p-4 font-semibold text-ink"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-st-conflict" />
          {wk(`warn_${c}`, c)}
        </p>
      ))}
      {notes.length > 0 && (
        <ul className="grid border-t border-rule">
          {notes.map((c) => (
            <li key={c} className="border-b border-rule py-[7px] text-[15px] text-body">
              {wk(`warn_${c}`, c)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Read-only witness card for responders at /c/:id: no transcript, no photo. */
export function WitnessCardSection({ card, expireAt }: { card: IncidentCard; expireAt: string }) {
  const { w, wk, lang } = useW()
  const fmt = dateTimeFormat(lang)
  const loc = card.location
  return (
    <div className="grid gap-5">
      <p className="text-muted">{w('responderNote')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-serif text-story text-ink">{wk(`type_${card.incident_type}`, card.incident_type)}</p>
        <PriorityChip priority={card.priority} />
      </div>
      <section aria-labelledby="rows-h" className="grid gap-2">
        <h2 id="rows-h" className="label-caps border-t border-ink pt-2 text-muted">
          {w('whatWeChecked')}
        </h2>
        <FieldRows fields={card.fields} />
      </section>
      <ScriptPanel script={card.operator_script} readOnly />
      {loc && (
        <a
          className="inline-flex min-h-12 items-center text-lg font-semibold underline"
          href={`https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {w('mapLink')} ({loc.lat.toFixed(4)}, {loc.lng.toFixed(4)})
        </a>
      )}
      <FirstAidCard aid={card.first_aid} />
      <p className="font-mono text-xs uppercase tracking-[0.04em] text-muted">
        {w('expiresAt')}: <time dateTime={expireAt}>{fmt.format(new Date(expireAt))}</time>
      </p>
    </div>
  )
}

import { StampGlyph } from '@/components/bulletin/Stamp'
import type { CardView } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { CONTRADICTS } from './VerdictMark'

/** The "What to do" section of the card ticket: contradiction warning, action and reasons. */
export function CardRisk({ risk, stale }: { risk: NonNullable<CardView['risk']>; stale: false | 'grayscale' }) {
  const { t, tk } = useI18n()
  const contradicts = risk.reasons.includes(CONTRADICTS)
  return (
    <section
      aria-labelledby="todo-h"
      data-tone={risk.tone}
      // A ruled newspaper section, not a coloured accent bar: signal colours only ever mean a status.
      className={cn('grid gap-3 border-ink pt-3', risk.tone === 'urgent' ? 'border-t-[3px] [border-top-style:double]' : 'border-t', stale)}
    >
      <h2 id="todo-h" className="label-caps text-ink">
        {t('whatToDo')}
      </h2>
      {contradicts && (
        // The forward claims a live alert is over: the one thing to read first. Never animated.
        <p
          data-testid="contradiction"
          className="flex items-start gap-2 rounded-[2px] border-2 border-l-8 border-st-conflict bg-surface p-3 text-lg font-semibold text-st-conflict"
        >
          <StampGlyph status="CONFLICT" className="mt-1" />
          {tk(`reason_${CONTRADICTS}`)}
        </p>
      )}
      <p className="font-serif text-story text-ink">{tk(`action_${risk.action}`)}</p>
      <ul className="grid border-t border-rule text-[0.9375rem]">
        {risk.reasons
          .filter((r) => r !== CONTRADICTS)
          .map((r) => (
            <li key={r} className="border-b border-rule py-2">
              {tk(`reason_${r}`, r)}
            </li>
          ))}
      </ul>
    </section>
  )
}

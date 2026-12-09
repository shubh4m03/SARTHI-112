import type { CSSProperties } from 'react'
import { CheckMark, CountUp } from '@/components/Motion'
import { Seal } from '@/components/Status'
import { useI18n } from '@/lib/i18n'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'

/** Scattered report fragments (words, place, voice note, a question) and where each drifts from. */
const CHIPS = [
  { text: 'do log ghayal', dx: -70, dy: -46, r: -9 },
  { text: 'GPS 31.25,75.70', dx: 64, dy: -30, r: 7 },
  { text: 'VOICE 0:42', dx: -54, dy: 34, r: 6 },
  { text: 'Sutlej rising?', dx: 72, dy: 44, r: -6 },
]

/**
 * Former Home hero illustration (no longer on Home; kept for its motion test): loose fragments of a report drift into place as the rows of a small
 * certificate, each row gets a drawn check, and the count climbs to 4. Decorative (aria-hidden),
 * lazy-loaded, CSS only. Under reduced motion it is the finished certificate, still.
 */
export default function HeroDemo() {
  const { t } = useI18n()
  const reduced = useReducedMotion()
  return (
    <div
      aria-hidden="true"
      data-testid="hero-demo"
      data-motion={reduced ? 'static' : 'animated'}
      className="certificate grid w-full max-w-sm gap-3 justify-self-center p-5"
    >
      <div className={cn('flex items-center gap-3', !reduced && 'hero-fade')}>
        <Seal className="size-10" />
        <p className="font-serif text-xl">{t('heroDemoTitle')}</p>
      </div>
      <ul className="grid gap-2">
        {CHIPS.map((c, i) => (
          <li
            key={c.text}
            className={cn(
              'flex items-center justify-between gap-3 border-b border-rule bg-surface px-3 py-1.5 font-mono text-sm',
              !reduced && 'chip-drift',
            )}
            style={
              { '--dx': `${c.dx}px`, '--dy': `${c.dy}px`, '--r': `${c.r}deg`, animationDelay: `${i * 160}ms` } as CSSProperties
            }
          >
            <span>{c.text}</span>
            <CheckMark delayMs={900 + i * 180} className="size-5" />
          </li>
        ))}
      </ul>
      <p className="text-sm font-semibold text-ink-soft">
        <CountUp to={CHIPS.length} delayMs={900} durationMs={900} className="text-st-verified" /> / {CHIPS.length}{' '}
        {t('heroDemoChecked')}
      </p>
    </div>
  )
}

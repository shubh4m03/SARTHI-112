import { Pause, Play } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '@/lib/i18n'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { statusText, type StampStatus } from './Stamp'
import { istParts } from './time'

export type TickerItem = {
  id: string
  /** Headline text. Plain text only. Seed items carry their "(simulated)" marker in the text. */
  text: string
  /** In-app link (e.g. "/c/AB12"). */
  href?: string
  /** Defaults to VERIFIED: the ticker carries verified headlines. */
  status?: StampStatus
  /** ISO time the headline was approved; shown as IST hh:mm. */
  at?: string
}

export type TickerProps = {
  items: readonly TickerItem[]
  /** Accessible name of the region. Defaults to the translated "Verified headlines". */
  label?: string
  className?: string
}

function Entry({ item, linked }: { item: TickerItem; linked: boolean }) {
  const { tk } = useI18n()
  const status = item.status ?? 'VERIFIED'
  return (
    <>
      <b className={cn('mr-2 font-mono text-[0.6875rem] font-medium tracking-[0.08em]', statusText(status))}>
        {tk(`stamp_${status}`, status).toLocaleUpperCase('en-IN')}
      </b>
      {item.at && <span className="mr-2 font-mono text-xs text-muted">{istParts(new Date(item.at)).time}</span>}
      {linked && item.href ? (
        <Link to={item.href} className="underline-offset-4 hover:underline">
          {item.text}
        </Link>
      ) : (
        <span>{item.text}</span>
      )}
    </>
  )
}

const LIST = 'flex shrink-0 items-baseline gap-10 pr-10'

/**
 * The reference ticker under the masthead: an ink "VERIFIED" label, then status-coloured mono tags
 * and headlines scrolling once every 48 s. Pauses on hover and keyboard focus, and with the visible
 * Pause / Play button (WCAG 2.2.2). Under reduced motion it is a static, scrollable line with no
 * button. Renders nothing without items: an empty ticker would imply "all clear".
 */
export function Ticker({ items, label, className }: TickerProps) {
  const { t } = useI18n()
  const reduced = useReducedMotion()
  const [paused, setPaused] = useState(false)
  if (items.length === 0) return null
  const name = label ?? t('tickerLabel')
  const moving = !reduced

  return (
    <section aria-label={name} data-testid="ticker" className={cn('border-b border-rule text-sm', className)}>
      <div className="mx-auto flex h-[42px] max-w-[1240px] items-center gap-4 px-6">
        <span className="shrink-0 bg-ink px-2 py-[3px] font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-paper">
          {t('tickerChip')}
        </span>
        <div
          className={cn(
            'ticker-viewport min-w-0 flex-1 whitespace-nowrap',
            moving ? 'overflow-hidden' : 'overflow-x-auto',
          )}
        >
          <div
            data-testid="ticker-track"
            data-paused={moving ? String(paused) : undefined}
            className={cn('flex w-max', moving && 'ticker-run')}
          >
            <ul aria-label={t('tickerItems')} className={LIST}>
              {items.map((item) => (
                <li key={item.id}>
                  <Entry item={item} linked />
                </li>
              ))}
            </ul>
            {/* Second copy for a seamless loop: hidden from assistive tech, and holds no links. */}
            {moving && (
              <ul aria-hidden="true" className={LIST}>
                {items.map((item) => (
                  <li key={item.id}>
                    <Entry item={item} linked={false} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {moving && (
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? t('tickerPlay') : t('tickerPause')}
            data-testid="ticker-pause"
            className="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-[2px] border border-ink bg-surface px-2 font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-ink hover:bg-paper-deep"
          >
            {paused ? <Play aria-hidden="true" className="size-3" /> : <Pause aria-hidden="true" className="size-3" />}
            <span aria-hidden="true">{paused ? t('tickerPlayShort') : t('tickerPauseShort')}</span>
          </button>
        )}
      </div>
    </section>
  )
}

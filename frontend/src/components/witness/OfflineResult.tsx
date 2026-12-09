import { useEffect, useRef } from 'react'
import { AiBusyBanner } from '@/components/AiMeta'
import { Stamp } from '@/components/bulletin/Stamp'
import { Call112 } from '@/components/Layout'
import { NotifyContacts } from '@/components/NotifyContacts'
import { Button } from '@/components/ui/button'
import { firstAidFor } from '@/lib/firstaid'
import type { SmsSummary } from '@/lib/sms'
import { useW, type WKey } from '@/lib/witnessStrings'
import { clip, formatClock, type Gps } from './helpers'

/**
 * Shown when the server cannot be reached, or when it answered that the AI check is busy (fail closed).
 * Everything here comes from the user's own words and the curated first-aid library on the phone:
 * no verification, no operator script, no AI claims. Static: nothing on this screen animates.
 */
export function OfflineResult({
  text,
  type,
  gps,
  at,
  draftNote,
  busy = false,
  onSave,
  onBack,
  onReset,
}: {
  text: string
  type: string
  gps: Gps | null
  at: Date
  draftNote: WKey | null
  /** The server was reached but the AI check was busy. Nothing to save for later: the report was sent. */
  busy?: boolean
  onSave: () => void
  onBack: () => void
  onReset: () => void
}) {
  const { w, wk, lang } = useW()
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => headingRef.current?.focus(), [])
  const label = wk(`type_${type}`, type)
  const aid = firstAidFor(type, lang)
  // Nothing was checked: the SMS says so and carries the user's words, not the keyword guess.
  const summary: SmsSummary = {
    type: label,
    unverified: true,
    condition: clip(text, 80),
    gps: gps ? { lat: gps.lat, lng: gps.lng, accuracy: gps.accuracy_m } : null,
    time: at,
  }
  const saved = draftNote === 'draftSaved'
  return (
    <div className="grid gap-8 desk:grid-cols-12 desk:items-start desk:gap-x-8">
      <div className="grid content-start gap-6 desk:col-span-8 desk:row-start-1">
        <section
          aria-labelledby="offline-h"
          className="grid gap-4 rounded-[2px] border-2 border-dashed border-ink border-l-[10px] border-l-st-neutral bg-surface px-6 pb-6 pt-[22px]"
        >
          <p className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="label-caps text-muted">{w('offlineKicker')}</span>
            <span className="font-mono text-xs uppercase tracking-[0.04em] text-muted">{formatClock(at)}</span>
          </p>
          <h1 id="offline-h" ref={headingRef} tabIndex={-1} className="font-serif text-lead font-normal text-ink outline-none">
            {w('offlineTitle')}
          </h1>
          <div>
            <Stamp status="OFFLINE" label={w('notVerified')} size="md" animate={false} />
          </div>
          {busy ? <AiBusyBanner /> : <p className="max-w-[60ch] text-dek text-muted">{w('offlineExplain')}</p>}
          <p className="flex flex-wrap items-baseline gap-x-3 border-t border-rule pt-3">
            <span className="label-caps text-muted">{w('offlineGuess')}</span>
            <span data-testid="offline-type" className="font-serif text-story text-ink">
              {label}
            </span>
          </p>
        </section>
      </div>
      <aside className="grid content-start gap-[14px] desk:col-span-4 desk:col-start-9 desk:row-span-2 desk:row-start-1">
        <Call112 className="min-h-16 w-full text-xl" />
        <NotifyContacts summary={summary} />
        <div className="grid gap-2 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
          {!saved && !busy && (
            <Button onClick={onSave} className="justify-self-stretch border-2 border-ink">
              {w('saveDraft')}
            </Button>
          )}
          <output className="block" aria-live="polite">
            {draftNote ? w(draftNote) : ''}
          </output>
          <Button variant="ghost" onClick={saved ? onReset : onBack} className="justify-self-start underline">
            {saved ? w('newReport') : w('backToReport')}
          </Button>
        </div>
      </aside>
      {aid && (
        <section aria-labelledby="offline-aid-h" className="grid gap-3 desk:col-span-8 desk:row-start-2">
          <h2 id="offline-aid-h" className="label-caps flex items-baseline gap-2.5 border-t border-ink pt-2 text-muted">
            <span className="text-ink">02</span>
            <span>{w('firstAid')}</span>
          </h2>
          <ol
            className="list-decimal border-t-[3px] border-double border-ink pl-8 text-lg marker:font-mono marker:text-sm marker:text-muted"
            lang={lang}
            data-testid="offline-first-aid"
          >
            {aid.steps.map((s) => (
              <li key={s} className="border-b border-rule py-2 pl-2">
                {s}
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted" lang={lang}>
            {aid.attribution}
          </p>
        </section>
      )}
    </div>
  )
}

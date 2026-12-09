import { AiBusyBanner } from '@/components/AiMeta'
import { Call112 } from '@/components/Layout'
import { classifyIncident } from '@/lib/classify'
import { firstAidFor } from '@/lib/firstaid'
import { useI18n } from '@/lib/i18n'
import { useW } from '@/lib/witnessStrings'

/**
 * The AI check was busy, so nothing was read or matched: fail closed. Generic safe advice, Call 112,
 * and (only from the user's own words, on this phone) the curated first-aid card. Never claims a check.
 */
export function BusyGuidance({ ownText }: { ownText: string | null }) {
  const { t, lang } = useI18n()
  const { w, wk } = useW()
  const type = ownText ? classifyIncident(ownText) : 'UNKNOWN'
  const aid = type === 'UNKNOWN' ? null : firstAidFor(type, lang)
  return (
    <>
      <AiBusyBanner />
      <section aria-labelledby="todo-h" data-tone="urgent" className="grid gap-3 border-t-2 border-ink pt-3">
        <h2 id="todo-h" className="label-caps text-ink">
          {t('whatToDo')}
        </h2>
        <p data-testid="busy-guidance" className="text-lg font-semibold">
          {t('busyGuidance')}
        </p>
        <Call112 className="min-h-16 w-full text-xl" />
      </section>
      {aid && (
        <section aria-labelledby="busy-aid-h" className="grid gap-2 border-t border-ink pt-3">
          <h2 id="busy-aid-h" className="font-serif text-story font-normal text-ink">
            {w('firstAid')}
          </h2>
          <p className="label-caps text-ink-soft">{w('offlineTitle')}</p>
          <p>
            {w('offlineGuess')}: <span data-testid="busy-type">{wk(`type_${type}`, type)}</span>
          </p>
          <ol className="grid list-decimal gap-1 pl-6 text-base marker:font-mono" lang={lang} data-testid="busy-first-aid">
            {aid.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <p className="text-sm text-ink-soft" lang={lang}>
            {aid.attribution}
          </p>
        </section>
      )}
    </>
  )
}

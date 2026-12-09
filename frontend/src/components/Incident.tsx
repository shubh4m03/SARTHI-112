import { Copy, Share2, Square, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { StatusBadge } from '@/components/Status'
import { Button } from '@/components/ui/button'
import type { FirstAid, IncidentCard, Priority, VerificationCheck } from '@/lib/api'
import type { Lang } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { fieldLabel, fieldValue, useW } from '@/lib/witnessStrings'

const PRIORITY_STYLE: Record<Priority, { symbol: string; cls: string }> = {
  CRITICAL: { symbol: '!!', cls: 'border-st-conflict text-st-conflict' },
  HIGH: { symbol: '!', cls: 'border-st-unconfirmed text-st-unconfirmed' },
  MEDIUM: { symbol: '•', cls: 'border-st-missing text-st-missing' },
}

/** Priority shown as symbol + text + colour. */
export function PriorityChip({ priority }: { priority: Priority }) {
  const { w, wk } = useW()
  const s = PRIORITY_STYLE[priority]
  return (
    <p data-testid="priority-chip" className={cn('inline-flex items-center gap-2 rounded-full border-2 bg-surface px-3 py-1 font-semibold', s.cls)}>
      <span aria-hidden="true">{s.symbol}</span>
      {w('priority')}: {wk(`priority_${priority}`, priority)}
    </p>
  )
}

/** One row per verified field. Rows are buttons when `onSelect` is given (evidence drawer). */
export function FieldRows({
  fields,
  onSelect,
  selected,
}: {
  fields: VerificationCheck[]
  onSelect?: (f: VerificationCheck) => void
  selected?: string | null
}) {
  const { wk } = useW()
  return (
    <ul className="grid gap-2" data-testid="field-rows">
      {fields.map((f) => {
        const value = fieldValue(f.field, f.claim, wk)
        const inner = (
          <>
            <span className="font-semibold">{fieldLabel(f.field, wk)}</span>
            {value && <span>{value}</span>}
            <StatusBadge status={f.status} />
            <span className="w-full text-sm text-ink-soft" lang="en">
              {f.reason}
            </span>
          </>
        )
        const cls = 'flex w-full flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-3 text-left'
        return (
          <li key={f.field} data-field={f.field}>
            {onSelect ? (
              <button
                type="button"
                className={cn(cls, 'min-h-12 hover:bg-paper-deep')}
                aria-expanded={selected === f.field}
                aria-controls="evidence-panel"
                onClick={() => onSelect(f)}
              >
                {inner}
              </button>
            ) : (
              <div className={cls}>{inner}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

const VOICE_LANG: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', pa: 'pa-IN' }

/** Pick a voice for the language; English may fall back to any English voice. */
export function pickVoice(voices: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice | null {
  const exact = voices.find((v) => v.lang.replace('_', '-').toLowerCase() === VOICE_LANG[lang].toLowerCase())
  if (exact) return exact
  return voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ?? null
}

/** "Tell the operator": the deterministic script with read-aloud, copy and share. Never animated. */
export function ScriptPanel({
  script,
  speakForMe = false,
  readOnly = false,
}: {
  script: IncidentCard['operator_script']
  speakForMe?: boolean
  readOnly?: boolean
}) {
  const { w, lang: uiLang } = useW()
  const [lang, setLang] = useState<Lang>(uiLang)
  const [note, setNote] = useState('')
  const [speaking, setSpeaking] = useState(false)
  useEffect(() => setLang(uiLang), [uiLang])
  useEffect(() => () => window.speechSynthesis?.cancel(), [])
  const text = script[lang]

  function speak() {
    const synth = window.speechSynthesis
    if (!synth) return setNote(w('noVoice'))
    if (speaking) {
      synth.cancel()
      return setSpeaking(false)
    }
    const voice = pickVoice(synth.getVoices(), lang)
    if (!voice) return setNote(w('noVoice'))
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice
    u.lang = voice.lang
    u.rate = 0.9
    u.onend = () => setSpeaking(false)
    setNote('')
    setSpeaking(true)
    synth.speak(u)
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setNote(w('copied'))
    } catch {
      setNote('')
    }
  }
  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ text })
        return
      } catch {
        return
      }
    }
    window.location.href = `sms:?body=${encodeURIComponent(text)}`
  }

  return (
    <section aria-labelledby="script-h" className="grid gap-3 rounded-xl border-2 border-ink bg-surface p-4">
      <h2 id="script-h" className="font-serif text-xl font-semibold">
        {w('tellOperator')}
      </h2>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">{w('scriptLanguage')}</legend>
        {(['en', 'hi', 'pa'] as Lang[]).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={lang === l}
            onClick={() => setLang(l)}
            lang={l}
            className={cn(
              'min-h-12 rounded-lg border-2 px-3 font-semibold',
              lang === l ? 'border-ink bg-ink text-paper' : 'border-line bg-surface',
            )}
          >
            {l === 'en' ? 'English' : l === 'hi' ? 'हिंदी' : 'ਪੰਜਾਬੀ'}
          </button>
        ))}
      </fieldset>
      <p lang={lang} data-testid="operator-script" className={cn('font-medium leading-relaxed', speakForMe ? 'text-3xl' : 'text-lg')}>
        {text}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={speak} size={speakForMe ? 'lg' : 'md'}>
          {speaking ? <Square aria-hidden="true" className="size-5" /> : <Volume2 aria-hidden="true" className="size-5" />}
          {speaking ? w('stop') : speakForMe ? w('playSpeaker') : w('readAloud')}
        </Button>
        <Button variant="outline" onClick={copy}>
          <Copy aria-hidden="true" className="size-5" />
          {w('copy')}
        </Button>
        {!readOnly && (
          <Button variant="outline" onClick={share}>
            <Share2 aria-hidden="true" className="size-5" />
            {w('shareText')}
          </Button>
        )}
      </div>
      <output className="block min-h-6 text-sm">{note}</output>
    </section>
  )
}

export function FirstAidCard({ aid }: { aid: FirstAid }) {
  const { w, lang } = useW()
  return (
    <section aria-labelledby="aid-h" className="grid gap-2 rounded-xl border border-line bg-surface p-4">
      <h2 id="aid-h" className="font-serif text-xl font-semibold">
        {w('firstAid')}
      </h2>
      <ol className="list-decimal grid gap-1 pl-6 text-lg" lang={lang}>
        {aid.steps[lang].map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="text-sm text-ink-soft" lang={lang}>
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
      <h2 id="warn-h" className="font-serif text-lg font-semibold">
        {w('warnings')}
      </h2>
      {alerts.map((c) => (
        <p key={c} role="alert" className="rounded-lg border-2 border-st-conflict bg-surface p-3 font-semibold text-st-conflict">
          <span aria-hidden="true">⚠ </span>
          {wk(`warn_${c}`, c)}
        </p>
      ))}
      {notes.length > 0 && (
        <ul className="list-disc pl-6">
          {notes.map((c) => (
            <li key={c}>{wk(`warn_${c}`, c)}</li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Read-only witness card for responders at /c/:id: no transcript, no photo. */
export function WitnessCardSection({ card, expireAt }: { card: IncidentCard; expireAt: string }) {
  const { w, wk, lang } = useW()
  const fmt = new Intl.DateTimeFormat(`${lang}-IN`, { dateStyle: 'medium', timeStyle: 'short' })
  const loc = card.location
  return (
    <div className="grid gap-5">
      <p className="text-ink-soft">{w('responderNote')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-serif text-2xl font-semibold">{wk(`type_${card.incident_type}`, card.incident_type)}</p>
        <PriorityChip priority={card.priority} />
      </div>
      <section aria-labelledby="rows-h" className="grid gap-2">
        <h2 id="rows-h" className="font-serif text-lg font-semibold">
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
      <p className="text-sm text-ink-soft">
        {w('expiresAt')}: <time dateTime={expireAt}>{fmt.format(new Date(expireAt))}</time>
      </p>
    </div>
  )
}

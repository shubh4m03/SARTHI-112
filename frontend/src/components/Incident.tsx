import { Copy, Share2, Square, TriangleAlert, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { StatusBadge } from '@/components/Status'
import { statusStripe } from '@/components/bulletin/Stamp'
import { checkStamp } from '@/components/witness/ui'
import { Button } from '@/components/ui/button'
import type { FirstAid, IncidentCard, Priority, VerificationCheck } from '@/lib/api'
import type { Lang } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { fieldLabel, fieldValue, useW } from '@/lib/witnessStrings'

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
            <span className="font-mono text-[0.6875rem] font-medium uppercase tracking-[0.08em] text-muted">
              {fieldLabel(f.field, wk)}
            </span>
            {value && <span className="font-serif text-xl leading-tight text-ink">{value}</span>}
            <StatusBadge status={f.status} />
            <span className="w-full border-t border-rule pt-1.5 text-sm text-body" lang="en">
              {f.reason}
            </span>
          </>
        )
        // Each row is a small story: 1.5px ink border, 8px status-coloured left stripe, 2px radius.
        const cls = cn(
          'flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[2px] border-[1.5px] border-l-8 border-ink bg-surface px-4 py-3 text-left',
          statusStripe(checkStamp(f.status)),
        )
        return (
          <li key={f.field} data-field={f.field}>
            {onSelect ? (
              <button
                type="button"
                className={cn(cls, 'min-h-12 hover:bg-paper-deep', selected === f.field && 'bg-paper-deep')}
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
    <section aria-labelledby="script-h" className="grid gap-3 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
      <h2 id="script-h" className="font-serif text-act font-normal text-ink">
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
              'min-h-12 rounded-[2px] border-2 px-3 font-semibold',
              lang === l ? 'border-ink bg-ink text-paper' : 'border-ink bg-surface text-ink hover:bg-paper-deep',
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
        <Button onClick={speak} size={speakForMe ? 'lg' : 'md'} className="border-2 border-ink">
          {speaking ? <Square aria-hidden="true" className="size-5" /> : <Volume2 aria-hidden="true" className="size-5" />}
          {speaking ? w('stop') : speakForMe ? w('playSpeaker') : w('readAloud')}
        </Button>
        <Button variant="outline" className="border-2" onClick={copy}>
          <Copy aria-hidden="true" className="size-5" />
          {w('copy')}
        </Button>
        {!readOnly && (
          <Button variant="outline" className="border-2" onClick={share}>
            <Share2 aria-hidden="true" className="size-5" />
            {w('shareText')}
          </Button>
        )}
      </div>
      <output className="block min-h-6 text-sm">{note}</output>
    </section>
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
  const fmt = new Intl.DateTimeFormat(`${lang}-IN`, { dateStyle: 'medium', timeStyle: 'short' })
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

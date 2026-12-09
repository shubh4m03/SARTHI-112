import { MapPin } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { PrivacyNotice } from '@/components/AiMeta'
import { CharCounter } from '@/components/CharCounter'
import { StepList } from '@/components/Motion'
import { Button } from '@/components/ui/button'
import { ApiError, checkMessage, type SampleId } from '@/lib/api'
import { useI18n, type StringKey } from '@/lib/i18n'

const MAX = 2000

/**
 * Sample forwards. Each has a server-side id: while the text is untouched the id is sent, and the
 * server uses its own canonical copy of the text (recorded answer when the AI quota is low).
 */
export const SAMPLES: { key: StringKey; id: SampleId; text: string }[] = [
  {
    key: 'sampleFlood',
    id: 'check-flood',
    text: 'Sutlej ka paani badh raha hai, Ludhiana mein flood aa gaya, turant ghar khali karo! Sabko forward karo',
  },
  { key: 'sampleDam', id: 'check-dam', text: 'भाखड़ा डैम के गेट खोल दिए गए हैं, नंगल और रोपड़ खाली करो, सबको भेजो' },
  { key: 'sampleRain', id: 'check-rain', text: 'Heavy rain in Phagwara, LPU ke paas underpass mein paani bhara hai' },
]

/** Router state handed to the card page when the AI check was busy: the user's own words, for offline guidance. */
export type BusyCheckState = { ownText: string }

type Geo = { lat: number; lng: number; accuracy_m: number }
type GeoState = { kind: 'idle' } | { kind: 'asking' } | { kind: 'ok'; geo: Geo } | { kind: 'denied' }

const STEPS: StringKey[] = ['stepUnderstand', 'stepChecking', 'stepDeciding']

export function ProgressSteps({ active }: { active: number }) {
  const { t } = useI18n()
  return (
    <StepList
      testId="progress-steps"
      active={active}
      labels={STEPS.map((k) => t(k))}
      stateText={{ done: t('stepDone'), now: t('stepNow'), wait: t('stepWait') }}
    />
  )
}

export default function Check() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [text, setText] = useState('')
  // A picked sample; dropped as soon as the user edits the text (then it is their own input).
  const [sampleId, setSampleId] = useState<SampleId | null>(null)
  const [geo, setGeo] = useState<GeoState>({ kind: 'idle' })
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState(0)
  const [error, setError] = useState<StringKey | null>(null)
  const errorRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (!busy) return
    const a = setTimeout(() => setStep(1), 1200)
    const b = setTimeout(() => setStep(2), 2600)
    return () => {
      clearTimeout(a)
      clearTimeout(b)
    }
  }, [busy])

  useEffect(() => {
    if (error) errorRef.current?.focus()
  }, [error])

  function askLocation() {
    if (!('geolocation' in navigator)) {
      setGeo({ kind: 'denied' })
      return
    }
    setGeo({ kind: 'asking' })
    navigator.geolocation.getCurrentPosition(
      (p) =>
        setGeo({
          kind: 'ok',
          geo: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy_m: Math.round(p.coords.accuracy) },
        }),
      () => setGeo({ kind: 'denied' }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const trimmed = text.trim()
    if (!trimmed || trimmed.length > MAX) {
      setError('errInvalid')
      return
    }
    setError(null)
    setStep(0)
    setBusy(true)
    try {
      const res = await checkMessage({ text: trimmed, sampleId, ...(geo.kind === 'ok' ? geo.geo : {}) })
      // Busy AI: the card page shows offline basic guidance, picked on this phone from the user's own words.
      const state: BusyCheckState | undefined = res.card.ai?.busy ? { ownText: trimmed } : undefined
      navigate(`/c/${encodeURIComponent(res.card.id)}`, state ? { state } : undefined)
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'server'
      setError(code === 'rate-limited' ? 'errRate' : code === 'invalid' ? 'errInvalid' : 'errGeneric')
      setBusy(false)
    }
  }

  if (busy) {
    return (
      <section aria-labelledby="check-title" className="grid max-w-2xl gap-6">
        <h1 id="check-title" className="font-serif text-3xl font-semibold">
          {t('checkTitle')}
        </h1>
        <ProgressSteps active={step} />
      </section>
    )
  }

  return (
    <section aria-labelledby="check-title" className="grid max-w-2xl gap-6">
      <div className="grid gap-2">
        <h1 id="check-title" className="font-serif text-3xl font-semibold">
          {t('checkTitle')}
        </h1>
        <p className="text-lg text-ink-soft">{t('checkIntro')}</p>
      </div>

      <form onSubmit={submit} className="grid gap-5" noValidate>
        <div className="grid gap-2">
          <label htmlFor="msg" className="text-lg font-semibold">
            {t('pasteLabel')}
          </label>
          <textarea
            id="msg"
            value={text}
            onChange={(e) => {
              setText(e.target.value.slice(0, MAX))
              setSampleId(null)
            }}
            maxLength={MAX}
            rows={6}
            aria-describedby="msg-count msg-privacy"
            className="w-full rounded-xl border-2 border-line bg-surface p-3 text-lg"
          />
          <CharCounter id="msg-count" used={text.length} max={MAX} label={t('charsLeft')} />
          <PrivacyNotice id="msg-privacy" />
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-2 font-semibold">{t('trySample')}</legend>
          <div className="flex flex-wrap gap-2">
            {SAMPLES.map((s) => (
              <Button
                key={s.key}
                variant="outline"
                onClick={() => {
                  setText(s.text)
                  setSampleId(s.id)
                }}
              >
                {t(s.key)}
              </Button>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-2 rounded-xl border border-line bg-surface p-4">
          <p id="loc-explain" className="text-base text-ink-soft">
            {t('locationExplain')}
          </p>
          <div>
            <Button
              variant="outline"
              onClick={askLocation}
              aria-describedby="loc-explain"
              disabled={geo.kind === 'asking'}
            >
              <MapPin aria-hidden="true" className="size-5" />
              {t('useLocation')}
            </Button>
          </div>
          <output className="block text-base">
            {geo.kind === 'ok' && `${t('locationOk')} ${geo.geo.accuracy_m} m.`}
            {geo.kind === 'denied' && t('locationDenied')}
          </output>
        </div>

        {error && (
          <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-xl border-2 border-st-conflict bg-surface p-3 font-semibold text-st-conflict">
            <span aria-hidden="true">⚠ </span>
            {t(error)}
          </p>
        )}

        <Button type="submit" size="lg" disabled={!text.trim()}>
          {t('submitCheck')}
        </Button>
      </form>
    </section>
  )
}

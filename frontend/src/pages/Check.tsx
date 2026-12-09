import { Check as CheckIcon, Circle, Loader, MapPin } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { ApiError, checkMessage } from '@/lib/api'
import { useI18n, type StringKey } from '@/lib/i18n'

const MAX = 2000

const SAMPLES: { key: StringKey; text: string }[] = [
  {
    key: 'sampleFlood',
    text: 'Sutlej ka paani badh raha hai, Ludhiana mein flood aa gaya, turant ghar khali karo! Sabko forward karo',
  },
  { key: 'sampleDam', text: 'भाखड़ा डैम के गेट खोल दिए गए हैं, नंगल और रोपड़ खाली करो, सबको भेजो' },
  { key: 'sampleRain', text: 'Heavy rain in Phagwara, LPU ke paas underpass mein paani bhara hai' },
]

type Geo = { lat: number; lng: number; accuracy_m: number }
type GeoState = { kind: 'idle' } | { kind: 'asking' } | { kind: 'ok'; geo: Geo } | { kind: 'denied' }

const STEPS: StringKey[] = ['stepUnderstand', 'stepChecking', 'stepDeciding']

export function ProgressSteps({ active }: { active: number }) {
  const { t } = useI18n()
  return (
    <ol aria-live="polite" className="grid gap-3" data-testid="progress-steps">
      {STEPS.map((key, i) => {
        const state = i < active ? 'stepDone' : i === active ? 'stepNow' : 'stepWait'
        return (
          <li key={key} className="flex items-center gap-3 text-lg">
            {i < active ? (
              <CheckIcon aria-hidden="true" className="size-6 text-st-verified" />
            ) : i === active ? (
              <Loader aria-hidden="true" className="size-6 animate-spin text-seal motion-reduce:animate-none" />
            ) : (
              <Circle aria-hidden="true" className="size-6 text-st-missing" />
            )}
            <span className={i === active ? 'font-semibold' : ''}>{t(key)}</span>
            <span className="sr-only">({t(state)})</span>
          </li>
        )
      })}
    </ol>
  )
}

export default function Check() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [text, setText] = useState('')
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
      const res = await checkMessage({ text: trimmed, ...(geo.kind === 'ok' ? geo.geo : {}) })
      navigate(`/c/${encodeURIComponent(res.card.id)}`)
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
            onChange={(e) => setText(e.target.value.slice(0, MAX))}
            maxLength={MAX}
            rows={6}
            aria-describedby="msg-count"
            className="w-full rounded-xl border-2 border-line bg-surface p-3 text-lg"
          />
          <p id="msg-count" className="text-sm text-ink-soft">
            {MAX - text.length} {t('charsLeft')}
          </p>
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-2 font-semibold">{t('trySample')}</legend>
          <div className="flex flex-wrap gap-2">
            {SAMPLES.map((s) => (
              <Button key={s.key} variant="outline" onClick={() => setText(s.text)}>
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

import { MapPin } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { PrivacyNotice } from '@/components/AiMeta'
import { StampGlyph } from '@/components/bulletin/Stamp'
import { StepList as FormSteps } from '@/components/bulletin/StepList'
import { useC, type CKey } from '@/components/card/strings'
import { CharCounter } from '@/components/CharCounter'
import { StepList } from '@/components/Motion'
import { Button } from '@/components/ui/button'
import { FileUpload } from '@/components/ui/file-upload'
import { Textarea } from '@/components/ui/input'
import { OUTLINE, Panel, PRIMARY, StepHeading } from '@/components/witness/ui'
import { ApiError, checkMessage, type SampleId } from '@/lib/api'
import { useI18n, type StringKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const MAX = 2000
const MAX_FILE = 5 * 1024 * 1024
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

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

/** What the drop zone holds. A text file fills the message box; a photo is a local reference only (never sent). */
type Upload = { file: File; previewUrl: string | null; note: CKey } | { file: null; note: CKey | null }

const STEPS: StringKey[] = ['stepUnderstand', 'stepChecking', 'stepDeciding']

/** Three-step progress list shown while a check runs. */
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

function Header() {
  const { t } = useI18n()
  const { c } = useC()
  // No bottom rule: the step list below opens with its own 1px rule (no doubled rules).
  return (
    <header className="grid gap-3">
      <p className="label-caps text-muted">{c('kindCheck')}</p>
      <h1 id="check-title" className="font-serif text-lead font-normal text-ink">
        {t('checkTitle')}
      </h1>
      <p className="max-w-[60ch] text-dek text-muted">{t('checkIntro')}</p>
    </header>
  )
}

/** 03 Result: what happens after Check, as a ruled list. While the check runs it shows live progress. */
function ResultColumn({ active }: { active: number | null }) {
  const { t } = useI18n()
  const { c } = useC()
  return (
    <section aria-labelledby="check-result-h" className="grid content-start gap-3.5">
      <StepHeading n={3} id="check-result-h">
        {c('stepResult')}
      </StepHeading>
      <Panel>
        {active === null ? (
          <ol className="grid border-t border-ink">
            {STEPS.map((k, i) => (
              <li key={k} className="grid grid-cols-[2.5rem_1fr] gap-3 border-b border-rule py-[7px] text-[15px] text-body">
                <span aria-hidden="true" className="font-mono text-xs text-muted">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span>{t(k)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <ProgressSteps active={active} />
        )}
      </Panel>
    </section>
  )
}

/** Check page: submit a forwarded message, then open its card. */
export default function Check() {
  const { t } = useI18n()
  const { c } = useC()
  const navigate = useNavigate()
  const [text, setText] = useState('')
  // A picked sample; dropped as soon as the user edits the text (then it is their own input).
  const [sampleId, setSampleId] = useState<SampleId | null>(null)
  const [geo, setGeo] = useState<GeoState>({ kind: 'idle' })
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState(0)
  const [error, setError] = useState<StringKey | null>(null)
  const [upload, setUpload] = useState<Upload>({ file: null, note: null })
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

  // The photo preview is a local object URL: release it when it is replaced or the page goes.
  const previewUrl = upload.file ? upload.previewUrl : null
  useEffect(() => {
    if (!previewUrl) return
    return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  async function pickFile(file: File) {
    if (file.size > MAX_FILE) return setUpload({ file: null, note: 'uploadTooBig' })
    const isText = file.type === 'text/plain' || /\.txt$/i.test(file.name)
    if (isText) {
      const body = await file.text()
      setText(body.slice(0, MAX))
      setSampleId(null)
      setUpload({ file, previewUrl: null, note: 'uploadTextFilled' })
      return
    }
    if (IMAGE_TYPES.includes(file.type)) {
      const url = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null
      setUpload({ file, previewUrl: url, note: 'uploadPhotoNote' })
      return
    }
    setUpload({ file: null, note: 'uploadUnsupported' })
  }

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

  const formSteps = [c('stepPaste'), c('stepReview'), c('stepResult')]

  if (busy) {
    return (
      <section aria-labelledby="check-title" className="grid gap-8">
        <Header />
        <FormSteps steps={formSteps} current={2} label={c('stepsLabel')} />
        <div className="desk:grid desk:grid-cols-12 desk:gap-x-8">
          <div className="desk:col-span-8">
            <ResultColumn active={step} />
          </div>
        </div>
      </section>
    )
  }

  return (
    <section aria-labelledby="check-title" className="grid gap-8">
      <Header />
      <FormSteps steps={formSteps} current={text.trim() ? 1 : 0} label={c('stepsLabel')} />

      <div className="grid gap-8 desk:grid-cols-12 desk:items-start desk:gap-x-8">
        <form onSubmit={submit} className="grid gap-8 desk:col-span-8" noValidate>
          <section aria-labelledby="check-paste-h" className="grid gap-3.5">
            <StepHeading n={1} id="check-paste-h">
              {c('stepPaste')}
            </StepHeading>
            <Panel className="grid gap-5">
              <div className="grid gap-2">
                <label htmlFor="msg" className="font-serif text-card text-ink">
                  {t('pasteLabel')}
                </label>
                <Textarea
                  id="msg"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value.slice(0, MAX))
                    setSampleId(null)
                  }}
                  maxLength={MAX}
                  rows={6}
                  aria-describedby="msg-count msg-privacy"
                  className="border-[1.5px] border-ink bg-paper"
                />
                <CharCounter id="msg-count" used={text.length} max={MAX} label={t('charsLeft')} />
                <PrivacyNotice id="msg-privacy" />
              </div>

              <fieldset className="grid gap-2 border-t border-rule pt-3">
                <legend className="label-caps float-left mb-2 w-full text-muted">{t('trySample')}</legend>
                <div className="flex flex-wrap gap-2">
                  {SAMPLES.map((s) => (
                    <Button
                      key={s.key}
                      variant="outline"
                      className={OUTLINE}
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

              {/* A UI wrapper around the text flow: nothing here is uploaded. A text file fills the box above;
                  a photo of a printed notice is shown only on this phone so its words can be typed in. */}
              <div className="grid gap-3 border-t border-rule pt-3">
                <FileUpload
                  id="notice-file"
                  label={c('uploadLabel')}
                  hint={c('uploadHint')}
                  accept="image/jpeg,image/png,image/webp,text/plain,.txt"
                  file={upload.file}
                  onFile={(f) => void pickFile(f)}
                  onClear={() => setUpload({ file: null, note: null })}
                  clearLabel={c('uploadClear')}
                  className="[&>label]:rounded-[2px] [&>label]:border-[1.5px] [&>label]:border-ink [&>label]:bg-paper"
                />
                <output data-testid="upload-note" className="block text-[15px] text-body">
                  {upload.note ? c(upload.note) : ''}
                </output>
                {previewUrl && (
                  <img
                    src={previewUrl}
                    alt={c('uploadPhotoAlt')}
                    className="block max-h-80 w-auto max-w-full rounded-[2px] border-2 border-ink"
                  />
                )}
              </div>
            </Panel>
          </section>

          <section aria-labelledby="check-review-h" className="grid gap-3.5">
            <StepHeading n={2} id="check-review-h">
              {c('stepReview')}
            </StepHeading>
            <Panel className="grid gap-4">
              <p id="loc-explain" className="text-[15px] text-body">
                {t('locationExplain')}
              </p>
              <div>
                <Button
                  variant="outline"
                  className={OUTLINE}
                  onClick={askLocation}
                  aria-describedby="loc-explain"
                  disabled={geo.kind === 'asking'}
                >
                  <MapPin aria-hidden="true" className="size-5" />
                  {t('useLocation')}
                </Button>
              </div>
              <output className="block font-mono text-xs uppercase tracking-[0.04em] text-muted">
                {geo.kind === 'ok' && `${t('locationOk')} ${geo.geo.accuracy_m} m.`}
                {geo.kind === 'denied' && t('locationDenied')}
              </output>

              {error && (
                <p
                  ref={errorRef}
                  tabIndex={-1}
                  role="alert"
                  className="flex items-start gap-2 rounded-[2px] border-2 border-ink border-l-8 border-l-st-conflict bg-surface p-4 font-semibold text-ink"
                >
                  <StampGlyph status="CONFLICT" className="mt-1 text-st-conflict" />
                  {t(error)}
                </p>
              )}

              <Button
                type="submit"
                size="lg"
                disabled={!text.trim()}
                className={cn('min-h-14 w-full text-lg', PRIMARY)}
              >
                {t('submitCheck')}
              </Button>
            </Panel>
          </section>
        </form>

        <div className="desk:col-span-4">
          <ResultColumn active={null} />
        </div>
      </div>
    </section>
  )
}

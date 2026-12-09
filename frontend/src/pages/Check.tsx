import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { StepList as FormSteps } from '@/components/bulletin/StepList'
import { useC } from '@/components/card/strings'
import { CheckHeader as Header } from '@/components/check/Header'
import { PasteSection } from '@/components/check/PasteSection'
import { ResultColumn } from '@/components/check/ResultColumn'
import { ReviewSection } from '@/components/check/ReviewSection'
import { MAX, type GeoState, type Upload } from '@/components/check/shared'
import { ApiError, checkMessage, type SampleId } from '@/lib/api'
import type { StringKey } from '@/lib/i18n'

export { ProgressSteps } from '@/components/check/ResultColumn'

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

/** Check page: submit a forwarded message, then open its card. */
export default function Check() {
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
          <PasteSection
            text={text}
            onText={(value) => {
              setText(value)
              setSampleId(null)
            }}
            samples={SAMPLES}
            onSample={(s) => {
              setText(s.text)
              setSampleId(s.id)
            }}
            upload={upload}
            previewUrl={previewUrl}
            onFile={(f) => void pickFile(f)}
            onClearUpload={() => setUpload({ file: null, note: null })}
          />
          <ReviewSection
            geo={geo}
            onAskLocation={askLocation}
            error={error}
            errorRef={errorRef}
            submitDisabled={!text.trim()}
          />
        </form>

        <div className="desk:col-span-4">
          <ResultColumn active={null} />
        </div>
      </div>
    </section>
  )
}

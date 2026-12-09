import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Analyzing } from '@/components/witness/Analyzing'
import { DraftQueue } from '@/components/witness/DraftQueue'
import { errorKey, MAX_CHARS, SAMPLE_REPORT, SAMPLE_REPORT_ID, toDraftGps, type Photo, type Step } from '@/components/witness/helpers'
import { OfflineResult } from '@/components/witness/OfflineResult'
import { ReportForm } from '@/components/witness/ReportForm'
import { Result } from '@/components/witness/Result'
import { useAnalyzingProgress } from '@/components/witness/useAnalyzingProgress'
import { useDraftQueue } from '@/components/witness/useDraftQueue'
import { useGps } from '@/components/witness/useGps'
import { useVoiceInput } from '@/components/witness/useVoiceInput'
import { type AnalyzeResponse, type SampleId } from '@/lib/api'
import { classifyIncident } from '@/lib/classify'
import { compressImage, readCaptureTime } from '@/lib/image'
import { addDraft, analyzeReport, isUnreachable } from '@/lib/queue'
import { useW, type WKey } from '@/lib/witnessStrings'

export { formatClock, formatElapsed, SAMPLE_REPORT, SAMPLE_REPORT_ID } from '@/components/witness/helpers'

/** Witness report flow: report, analyzing, then result or offline draft. */
export default function Witness() {
  const { lang } = useW()
  const [step, setStep] = useState<Step>('report')
  const textRef = useRef<HTMLTextAreaElement>(null)
  const { gps, gpsState, askLocation } = useGps()
  const [text, setText] = useState('')
  // The picked sample; dropped as soon as the text is edited or added to (then it is the user's own input).
  const [sampleId, setSampleId] = useState<SampleId | null>(null)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [speakForMe, setSpeakForMe] = useState(false)
  const [error, setError] = useState<WKey | null>(null)
  const [result, setResult] = useState<AnalyzeResponse | null>(null)
  const [startedAt, setStartedAt] = useState(0)
  const [offline, setOffline] = useState<{ type: string; at: Date; busy: boolean } | null>(null)
  const [draftNote, setDraftNote] = useState<WKey | null>(null)
  const errorRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (error && step === 'report') errorRef.current?.focus()
  }, [error, step])

  const voice = useVoiceInput((transcript) => {
    setText((cur) => (cur ? `${cur} ${transcript}` : transcript).slice(0, MAX_CHARS))
    setSampleId(null)
  })
  const queue = useDraftQueue(textRef)
  const progress = useAnalyzingProgress(step)

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url)
  }, [photo])

  async function onPhoto(file: File | undefined) {
    if (!file) return
    const exif = await readCaptureTime(file) // before compression: the canvas drops metadata
    try {
      const blob = await compressImage(file)
      setPhoto({ blob, url: URL.createObjectURL(blob), exif })
    } catch {
      setError('errInvalid')
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const clean = text.trim()
    if (!clean) return setError('needText')
    setError(null)
    setDraftNote(null)
    setStartedAt((s) => s || Date.now())
    const goOffline = (busy = false) => {
      setOffline({ type: classifyIncident(clean), at: new Date(), busy })
      setStep('offline')
    }
    if (navigator.onLine === false) return goOffline()
    setStep('analyzing')
    try {
      const r = await analyzeReport({
        text: clean,
        image: photo?.blob ?? null,
        exifTime: photo?.exif ?? null,
        gps: toDraftGps(gps),
        capturedAt: new Date().toISOString(),
        sampleId,
      })
      // AI check busy: fail closed to the same offline basic guidance, from the user's own words.
      if (r.card.ai?.busy) return goOffline(true)
      setResult(r)
      setStep('result')
    } catch (err) {
      if (isUnreachable(err)) return goOffline()
      setError(errorKey(err))
      setStep('report')
    }
  }

  async function saveDraft() {
    try {
      await addDraft(
        { text: text.trim(), gps: toDraftGps(gps), image: photo?.blob ?? null, exifTime: photo?.exif ?? null, lang },
        new Date(startedAt || Date.now()),
      )
      setDraftNote('draftSaved')
    } catch {
      setDraftNote('draftSaveFailed')
    }
    await queue.refreshDrafts()
  }

  function reset() {
    setResult(null)
    setOffline(null)
    setDraftNote(null)
    setText('')
    setSampleId(null)
    setPhoto(null)
    setStartedAt(0)
    setStep('report')
  }

  const next = queue.viewSent ? queue.sent[0] : undefined
  if (next && step !== 'analyzing' && step !== 'result') {
    return (
      <Result
        key={next.draft.id}
        data={next.result}
        transcript={next.draft.text}
        photoUrl={null}
        startedAt={Date.parse(next.draft.capturedAt)}
        speakForMe={speakForMe}
        times={{ capturedAt: next.draft.capturedAt, analyzedAt: next.analyzedAt }}
        onUpdate={queue.updateNext}
        onReset={queue.closeNext}
      />
    )
  }

  if (step === 'offline' && offline) {
    return (
      <OfflineResult
        text={text}
        type={offline.type}
        gps={gps}
        at={offline.at}
        draftNote={draftNote}
        busy={offline.busy}
        onSave={() => void saveDraft()}
        onBack={() => setStep('report')}
        onReset={reset}
      />
    )
  }

  if (step === 'result' && result) {
    return (
      <Result
        data={result}
        transcript={text}
        photoUrl={photo?.url ?? null}
        startedAt={startedAt}
        speakForMe={speakForMe}
        onUpdate={(card, token) => setResult((r) => (r ? { ...r, card, analysis_token: token } : r))}
        onReset={reset}
      />
    )
  }

  if (step === 'analyzing') {
    return <Analyzing active={progress} />
  }

  return (
    <ReportForm
      onSubmit={submit}
      queue={<DraftQueue {...queue.panel} />}
      error={error}
      errorRef={errorRef}
      voice={voice}
      text={text}
      textRef={textRef}
      onText={(value) => {
        setText(value.slice(0, MAX_CHARS))
        setSampleId(null)
      }}
      onSample={() => {
        setText(SAMPLE_REPORT)
        setSampleId(SAMPLE_REPORT_ID)
      }}
      photo={photo}
      onPhoto={(file) => void onPhoto(file)}
      onRemovePhoto={() => setPhoto(null)}
      gps={gps}
      gpsState={gpsState}
      onAskLocation={askLocation}
      speakForMe={speakForMe}
      onToggleSpeak={() => setSpeakForMe((v) => !v)}
    />
  )
}

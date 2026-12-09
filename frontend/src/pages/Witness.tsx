import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Analyzing } from '@/components/witness/Analyzing'
import { DraftQueue } from '@/components/witness/DraftQueue'
import {
  errorKey,
  MAX_CHARS,
  SAMPLE_REPORT,
  SAMPLE_REPORT_ID,
  toDraftGps,
  type Gps,
  type Photo,
  type Step,
} from '@/components/witness/helpers'
import { OfflineResult } from '@/components/witness/OfflineResult'
import { ReportForm } from '@/components/witness/ReportForm'
import { Result } from '@/components/witness/Result'
import { useRecorder } from '@/components/witness/useRecorder'
import { witnessApi, type AnalyzeResponse, type SampleId } from '@/lib/api'
import { classifyIncident } from '@/lib/classify'
import { compressImage, readCaptureTime } from '@/lib/image'
import { addDraft, analyzeReport, deleteDraft, flushQueue, isUnreachable, listDrafts, type Draft, type Sent } from '@/lib/queue'
import { useW, type WKey } from '@/lib/witnessStrings'

export { formatClock, formatElapsed, SAMPLE_REPORT, SAMPLE_REPORT_ID } from '@/components/witness/helpers'

/** Witness report flow: report, analyzing, then result or offline draft. */
export default function Witness() {
  const { lang } = useW()
  const [step, setStep] = useState<Step>('report')
  const [text, setText] = useState('')
  // The picked sample; dropped as soon as the text is edited or added to (then it is the user's own input).
  const [sampleId, setSampleId] = useState<SampleId | null>(null)
  const [voiceNote, setVoiceNote] = useState<WKey | null>(null)
  const [transcribing, setTranscribing] = useState(false)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [gps, setGps] = useState<Gps | null>(null)
  const [gpsState, setGpsState] = useState<'idle' | 'asking' | 'ok' | 'denied'>('idle')
  const [speakForMe, setSpeakForMe] = useState(false)
  const [error, setError] = useState<WKey | null>(null)
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<AnalyzeResponse | null>(null)
  const [startedAt, setStartedAt] = useState(0)
  const [offline, setOffline] = useState<{ type: string; at: Date; busy: boolean } | null>(null)
  const [draftNote, setDraftNote] = useState<WKey | null>(null)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [sent, setSent] = useState<Sent<AnalyzeResponse>[]>([])
  // A queued result opens only when the user asks: it never replaces the form on its own.
  const [viewSent, setViewSent] = useState(false)
  const [queueNote, setQueueNote] = useState<WKey | null>(null)
  const queueHeadingRef = useRef<HTMLHeadingElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const deleteRefs = useRef(new Map<string, HTMLButtonElement>())
  const [focusAfterDelete, setFocusAfterDelete] = useState<string | null>(null)
  const errorRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (error && step === 'report') errorRef.current?.focus()
  }, [error, step])

  const recorder = useRecorder(
    async (blob) => {
      setTranscribing(true)
      setVoiceNote(null)
      try {
        const r = await witnessApi.transcribe(blob)
        setText((cur) => (cur ? `${cur} ${r.transcript}` : r.transcript).slice(0, MAX_CHARS))
        setSampleId(null)
      } catch {
        setVoiceNote('transcribeFailed')
      } finally {
        setTranscribing(false)
      }
    },
    () => setVoiceNote('micUnavailable'),
  )

  useEffect(() => {
    if (step !== 'analyzing') return
    setProgress(0)
    const a = window.setTimeout(() => setProgress(1), 1200)
    const b = window.setTimeout(() => setProgress(2), 3000)
    return () => {
      window.clearTimeout(a)
      window.clearTimeout(b)
    }
  }, [step])

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url)
  }, [photo])

  const refreshDrafts = useCallback(async () => {
    try {
      setDrafts(await listDrafts())
    } catch {
      setDrafts([])
    }
  }, [])

  // Queued drafts are sent oldest first when the page opens and whenever the phone comes back online.
  // One flush runs per page (shared in queue.ts); results of a flush that outlives this mount wait
  // for the next one. An AI-busy reply keeps the draft for later.
  useEffect(() => {
    let alive = true
    async function flush() {
      if (navigator.onLine === false) return
      let busy = false
      try {
        const done = await flushQueue(analyzeReport, {
          keep: (r) => {
            const b = Boolean(r.card.ai?.busy)
            busy ||= b
            return b
          },
          active: () => alive,
        })
        if (!alive) return
        if (done.length) {
          setSent((s) => [...s, ...done])
          setQueueNote('queueReady')
        } else if (busy) setQueueNote('queueBusy')
      } catch {
        // Storage unavailable: drafts stay where they are.
      }
      if (alive) await refreshDrafts()
    }
    void refreshDrafts().then(() => flush())
    window.addEventListener('online', flush)
    return () => {
      alive = false
      window.removeEventListener('online', flush)
    }
  }, [refreshDrafts])

  // After a delete, focus moves to the next draft's Delete button, else the queue heading, else the
  // report box, so keyboard and screen-reader users are not dropped to the top of the page.
  useEffect(() => {
    if (focusAfterDelete === null) return
    const nextBtn = drafts.find((d) => d.id === focusAfterDelete) ? deleteRefs.current.get(focusAfterDelete) : undefined
    ;(nextBtn ?? (drafts.length ? queueHeadingRef.current : textRef.current))?.focus()
    setFocusAfterDelete(null)
  }, [drafts, focusAfterDelete])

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

  function askLocation() {
    if (!navigator.geolocation) return setGpsState('denied')
    setGpsState('asking')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setGps({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy_m: p.coords.accuracy })
        setGpsState('ok')
      },
      () => setGpsState('denied'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    )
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
    await refreshDrafts()
  }

  async function removeDraft(id: string) {
    const i = drafts.findIndex((d) => d.id === id)
    const after = drafts[i + 1] ?? drafts[i - 1]
    await deleteDraft(id).catch(() => undefined)
    await refreshDrafts()
    setQueueNote('draftDeleted')
    setFocusAfterDelete(after ? after.id : '')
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

  const next = viewSent ? sent[0] : undefined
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
        onUpdate={(card, token) =>
          setSent((list) => list.map((x, i) => (i === 0 ? { ...x, result: { ...x.result, card, analysis_token: token } } : x)))
        }
        onReset={() => {
          setSent((list) => list.slice(1))
          setViewSent(false)
          setQueueNote(null)
        }}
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
      queue={
        <DraftQueue
          note={queueNote}
          sentCount={sent.length}
          onViewSent={() => setViewSent(true)}
          drafts={drafts}
          headingRef={queueHeadingRef}
          deleteRefs={deleteRefs}
          onDelete={(id) => void removeDraft(id)}
        />
      }
      error={error}
      errorRef={errorRef}
      voice={{
        recording: recorder.recording,
        seconds: recorder.seconds,
        transcribing,
        note: voiceNote,
        onToggle: () => (recorder.recording ? recorder.stop() : void recorder.start()),
      }}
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

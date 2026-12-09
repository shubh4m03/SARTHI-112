import { Camera, Copy, Link2, MapPin, Mic, QrCode, Square } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { EvidencePanel } from '@/components/EvidencePanel'
import { FieldRows, FirstAidCard, PriorityChip, ScriptPanel, Warnings } from '@/components/Incident'
import { Call112 } from '@/components/Layout'
import { Button } from '@/components/ui/button'
import { ApiError, witnessApi, type AnalyzeResponse, type IncidentCard, type VerificationCheck } from '@/lib/api'
import { compressImage, readCaptureTime } from '@/lib/image'
import { cn } from '@/lib/utils'
import { useW, type WKey } from '@/lib/witnessStrings'

const QrBlock = lazy(() => import('@/components/QrBlock'))

const MAX_CHARS = 2000
const MAX_RECORD_S = 60
export const SAMPLE_REPORT =
  'Truck hit a bike near LPU main gate, do log ghayal hain, ek aadmi road pe pada hai, khoon nikal raha hai, gaadiyan abhi bhi chal rahi hain'

type Gps = { lat: number; lng: number; accuracy_m: number }
type Step = 'report' | 'analyzing' | 'result'

function errorKey(e: unknown): WKey {
  if (e instanceof ApiError && e.code === 'rate-limited') return 'errRate'
  if (e instanceof ApiError && e.code === 'invalid') return 'errInvalid'
  return 'errGeneric'
}

export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

/** Golden-hour timer: calm count since the report, no flashing, not announced every second. */
function GoldenTimer({ startedAt }: { startedAt: number }) {
  const { w } = useW()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  return (
    <p className="text-base">
      <span className="font-semibold">{w('timeSince')}: </span>
      <span role="timer" aria-live="off" className="font-mono text-xl tabular-nums">
        {formatElapsed(now - startedAt)}
      </span>
    </p>
  )
}

/** Tap-to-record voice input. Auto-stops at 60 s, then the audio is transcribed. */
function useRecorder(onAudio: (blob: Blob) => void, onUnavailable: () => void) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const rec = useRef<MediaRecorder | null>(null)
  const timer = useRef<number | null>(null)
  const alive = useRef(true)

  function cleanup() {
    if (timer.current !== null) window.clearInterval(timer.current)
    timer.current = null
    rec.current?.stream.getTracks().forEach((t) => t.stop())
    rec.current = null
    setRecording(false)
  }
  useEffect(() => {
    alive.current = true
    return () => {
      // Leaving the page: stop the mic and drop the recording. Nothing is uploaded.
      alive.current = false
      if (rec.current) rec.current.onstop = null
      stop()
      cleanup()
    }
  }, [])

  async function start() {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return onUnavailable()
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      return onUnavailable()
    }
    const mime = MediaRecorder.isTypeSupported?.('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : ''
    const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
    const chunks: Blob[] = []
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    r.onstop = () => {
      const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' })
      cleanup()
      if (blob.size && alive.current) onAudio(blob)
    }
    rec.current = r
    r.start()
    setSeconds(0)
    setRecording(true)
    timer.current = window.setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_RECORD_S) stop()
        return Math.min(s + 1, MAX_RECORD_S)
      })
    }, 1000)
  }
  function stop() {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop()
  }
  return { recording, seconds, start, stop }
}

function Progress({ active }: { active: number }) {
  const { w } = useW()
  const steps: WKey[] = ['stepUnderstand', 'stepEvidence', 'stepPrepare']
  return (
    <ol aria-live="polite" data-testid="witness-progress" className="grid gap-2">
      {steps.map((s, i) => {
        const state = i < active ? 'stepDone' : i === active ? 'stepNow' : 'stepWait'
        return (
          <li key={s} className={cn('flex items-center gap-3 text-lg', i > active && 'text-ink-soft')}>
            <span aria-hidden="true" className="w-6 text-center">
              {i < active ? '✓' : i === active ? '→' : '○'}
            </span>
            <span>
              {w(s)} <span className="sr-only">({w(state)})</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function Question({
  card,
  onAnswer,
  busy,
}: {
  card: IncidentCard
  onAnswer: (a: 'yes' | 'no' | 'not_sure') => void
  busy: boolean
}) {
  const { w, lang } = useW()
  const q = card.clarifying_question
  const ref = useRef<HTMLHeadingElement>(null)
  const qid = q?.id
  useEffect(() => {
    if (qid) ref.current?.focus()
  }, [qid])
  if (!q) return null
  return (
    <section aria-labelledby="q-h" className="grid gap-3 rounded-xl border-2 border-st-user bg-surface p-4">
      <h2 id="q-h" ref={ref} tabIndex={-1} className="font-serif text-xl font-semibold outline-none">
        {w('question')}
      </h2>
      <p lang={lang} className="text-lg">
        {q.text[lang]}
      </p>
      <div className="grid grid-cols-3 gap-2">
        <Button size="lg" disabled={busy} onClick={() => onAnswer('yes')}>
          {w('yes')}
        </Button>
        <Button size="lg" variant="outline" disabled={busy} onClick={() => onAnswer('no')}>
          {w('no')}
        </Button>
        <Button size="lg" variant="outline" disabled={busy} onClick={() => onAnswer('not_sure')}>
          {w('notSure')}
        </Button>
      </div>
    </section>
  )
}

function ResponderLink({ token }: { token: string }) {
  const { w } = useW()
  const [cardId, setCardId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<WKey | null>(null)
  const [qr, setQr] = useState(false)
  const [copied, setCopied] = useState(false)
  const url = cardId ? `${window.location.origin}/c/${encodeURIComponent(cardId)}` : ''

  async function create() {
    setBusy(true)
    setErr(null)
    try {
      setCardId((await witnessApi.share(token)).card_id)
    } catch (e) {
      setErr(errorKey(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section aria-labelledby="link-h" className="grid gap-3">
      <h2 id="link-h" className="sr-only">
        {w('createLink')}
      </h2>
      {!cardId && (
        <Button variant="outline" onClick={create} disabled={busy} className="justify-self-start">
          <Link2 aria-hidden="true" className="size-5" />
          {w('createLink')}
        </Button>
      )}
      {err && <p role="alert">{w(err)}</p>}
      {cardId && (
        <div className="grid gap-2">
          <output className="block">{w('linkReady')}</output>
          <Link to={`/c/${encodeURIComponent(cardId)}`} className="break-all text-lg font-semibold underline">
            {w('openLink')}
          </Link>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url)
                  setCopied(true)
                } catch {
                  setCopied(false)
                }
              }}
            >
              <Copy aria-hidden="true" className="size-5" />
              {w('copyLink')}
            </Button>
            <Button variant="outline" onClick={() => setQr((v) => !v)} aria-expanded={qr}>
              <QrCode aria-hidden="true" className="size-5" />
              {w('showQr')}
            </Button>
          </div>
          <output className="block text-sm">{copied ? w('copied') : ''}</output>
          {qr && (
            <Suspense fallback={<output>…</output>}>
              <QrBlock url={url} label={w('qrLabel')} />
            </Suspense>
          )}
        </div>
      )}
    </section>
  )
}

function Result({
  data,
  transcript,
  photoUrl,
  startedAt,
  speakForMe,
  onUpdate,
  onReset,
}: {
  data: AnalyzeResponse
  transcript: string
  photoUrl: string | null
  startedAt: number
  speakForMe: boolean
  onUpdate: (card: IncidentCard, token: string) => void
  onReset: () => void
}) {
  const { w, wk } = useW()
  const card = data.card
  const [selected, setSelected] = useState<VerificationCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [closedNote, setClosedNote] = useState(false)
  const [clarifyErr, setClarifyErr] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const rowsRef = useRef<HTMLHeadingElement>(null)
  const errRef = useRef<HTMLParagraphElement>(null)
  const [focusRows, setFocusRows] = useState(0)
  useEffect(() => headingRef.current?.focus(), [])
  // After an answer with no follow-up question, focus moves to the updated rows.
  useEffect(() => {
    if (focusRows) rowsRef.current?.focus()
  }, [focusRows])
  useEffect(() => {
    if (clarifyErr) errRef.current?.focus()
  }, [clarifyErr])

  async function answer(a: 'yes' | 'no' | 'not_sure') {
    const q = card.clarifying_question
    if (!q) return
    setBusy(true)
    setClarifyErr(false)
    try {
      const r = await witnessApi.clarify(data.analysis_token, q.id, a)
      setSelected(null)
      onUpdate(r.card, r.analysis_token)
      // A new question takes focus itself (Question effect); otherwise go to the rows.
      if (!r.card.clarifying_question) setFocusRows((n) => n + 1)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'conflict') {
        setClosedNote(true)
        onUpdate({ ...card, clarifying_question: null }, data.analysis_token)
        setFocusRows((n) => n + 1)
      } else {
        setClarifyErr(true) // e.g. the 30-minute analysis token expired
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn('grid gap-6', speakForMe && 'text-xl')}>
      <article className="certificate grid gap-5 rounded-[var(--radius-card)] p-5 sm:p-8">
        <header className="grid gap-2">
          <h1 id="result-h" ref={headingRef} tabIndex={-1} className="font-serif text-3xl font-semibold outline-none">
            {w('resultTitle')}
          </h1>
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-serif text-2xl font-semibold" data-testid="incident-type">
              {wk(`type_${card.incident_type}`, card.incident_type)}
            </p>
            <PriorityChip priority={card.priority} />
          </div>
          <GoldenTimer startedAt={startedAt} />
        </header>
        <Warnings codes={card.warnings} />
        {closedNote && <output className="block">{w('questionClosed')}</output>}
        {clarifyErr && (
          <p ref={errRef} tabIndex={-1} role="alert" className="rounded-xl border-2 border-st-conflict bg-surface p-3 font-semibold text-st-conflict">
            {w('clarifyFailed')}
          </p>
        )}
        <Question card={card} onAnswer={answer} busy={busy} />
        <section aria-labelledby="rows-h" className="grid gap-2">
          <h2 id="rows-h" ref={rowsRef} tabIndex={-1} className="font-serif text-xl font-semibold outline-none">
            {w('whatWeChecked')}
          </h2>
          <p className="text-sm text-ink-soft">{w('tapRow')}</p>
          <FieldRows
            fields={card.fields}
            selected={selected?.field ?? null}
            onSelect={(f) => setSelected((cur) => (cur?.field === f.field ? null : f))}
          />
          {selected && (
            <EvidencePanel
              check={card.fields.find((f) => f.field === selected.field) ?? selected}
              transcript={transcript}
              photoUrl={photoUrl}
              detections={data.image_analysis?.detections ?? []}
              onClose={() => setSelected(null)}
            />
          )}
        </section>
      </article>
      <ScriptPanel script={card.operator_script} speakForMe={speakForMe} />
      <Call112 className="min-h-20 w-full text-2xl" />
      <FirstAidCard aid={card.first_aid} />
      {/* key: a new answer means new verified facts, so an old link must be made again */}
      <ResponderLink key={data.analysis_token} token={data.analysis_token} />
      <Button variant="ghost" onClick={onReset} className="justify-self-start underline">
        {w('newReport')}
      </Button>
    </div>
  )
}

export default function Witness() {
  const { w } = useW()
  const [step, setStep] = useState<Step>('report')
  const [text, setText] = useState('')
  const [voiceNote, setVoiceNote] = useState<WKey | null>(null)
  const [transcribing, setTranscribing] = useState(false)
  const [photo, setPhoto] = useState<{ blob: Blob; url: string; exif: string | null } | null>(null)
  const [gps, setGps] = useState<Gps | null>(null)
  const [gpsState, setGpsState] = useState<'idle' | 'asking' | 'ok' | 'denied'>('idle')
  const [speakForMe, setSpeakForMe] = useState(false)
  const [error, setError] = useState<WKey | null>(null)
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<AnalyzeResponse | null>(null)
  const [startedAt, setStartedAt] = useState(0)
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
    setStartedAt((s) => s || Date.now())
    setStep('analyzing')
    try {
      const r = await witnessApi.analyze({
        text: clean,
        image: photo?.blob ?? null,
        exif_time: photo?.exif ?? null,
        ...(gps ?? {}),
      })
      setResult(r)
      setStep('result')
    } catch (err) {
      setError(errorKey(err))
      setStep('report')
    }
  }

  function reset() {
    setResult(null)
    setText('')
    setPhoto(null)
    setStartedAt(0)
    setStep('report')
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
    return (
      <section aria-labelledby="analyzing-h" className="grid gap-6 py-6">
        <h1 id="analyzing-h" className="font-serif text-3xl font-semibold">
          {w('title')}
        </h1>
        <Progress active={progress} />
        <Call112 className="w-full" />
      </section>
    )
  }

  const left = MAX_CHARS - text.length
  return (
    <form onSubmit={submit} aria-labelledby="witness-h" className="grid gap-6 py-4">
      <div className="grid gap-2">
        <h1 id="witness-h" className="font-serif text-3xl font-semibold sm:text-4xl">
          {w('title')}
        </h1>
        <p className="text-lg text-ink-soft">{w('intro')}</p>
      </div>

      {error && (
        <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-xl border-2 border-st-conflict bg-surface p-3 font-semibold text-st-conflict">
          {w(error)}
        </p>
      )}

      <section aria-labelledby="voice-h" className="grid gap-3">
        <h2 id="voice-h" className="font-serif text-xl font-semibold">
          {w('voiceHeading')}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="lg"
            variant={recorder.recording ? 'danger' : 'primary'}
            aria-pressed={recorder.recording}
            onClick={() => (recorder.recording ? recorder.stop() : recorder.start())}
            disabled={transcribing}
          >
            {recorder.recording ? <Square aria-hidden="true" className="size-5" /> : <Mic aria-hidden="true" className="size-5" />}
            {recorder.recording ? w('stopRecord') : w('record')}
          </Button>
          {recorder.recording && (
            <p className="font-mono text-lg tabular-nums">
              {w('recording')} <span role="timer">{formatElapsed(recorder.seconds * 1000)}</span> / 01:00
            </p>
          )}
        </div>
        <p className="text-sm text-ink-soft">{w('maxMinute')}</p>
        <output className="block min-h-6" aria-live="polite">
          {transcribing ? w('transcribing') : voiceNote ? w(voiceNote) : ''}
        </output>
      </section>

      <div className="grid gap-2">
        <label htmlFor="report-text" className="text-lg font-semibold">
          {w('transcriptLabel')}
        </label>
        <p id="report-help" className="text-sm text-ink-soft">
          {w('transcriptHelp')}
        </p>
        <textarea
          id="report-text"
          value={text}
          maxLength={MAX_CHARS}
          rows={6}
          aria-describedby="report-help report-count"
          onChange={(e) => setText(e.target.value)}
          className="w-full rounded-xl border-2 border-line bg-surface p-3 text-lg"
        />
        <p id="report-count" className="text-sm text-ink-soft">
          {left} {w('charsLeft')}
        </p>
        <Button variant="outline" className="justify-self-start" onClick={() => setText(SAMPLE_REPORT)}>
          {w('trySample')}
        </Button>
      </div>

      <section aria-labelledby="photo-h" className="grid gap-2">
        <h2 id="photo-h" className="font-serif text-xl font-semibold">
          {w('photoHeading')}
        </h2>
        <p id="photo-help" className="text-sm text-ink-soft">
          {w('photoHelp')}
        </p>
        <label
          htmlFor="photo-input"
          className="inline-flex min-h-12 cursor-pointer items-center gap-2 justify-self-start rounded-xl border-2 border-ink px-5 font-semibold focus-within:outline focus-within:outline-3 focus-within:outline-seal-bright"
        >
          <Camera aria-hidden="true" className="size-5" />
          {w('photoLabel')}
          <input
            id="photo-input"
            type="file"
            accept="image/*"
            capture="environment"
            aria-describedby="photo-help"
            className="sr-only"
            onChange={(e) => void onPhoto(e.target.files?.[0])}
          />
        </label>
        {photo && (
          <div className="flex flex-wrap items-center gap-3">
            <img src={photo.url} alt={w('photoAlt')} className="h-24 w-auto rounded-lg border border-line" />
            <Button variant="ghost" onClick={() => setPhoto(null)}>
              {w('removePhoto')}
            </Button>
          </div>
        )}
      </section>

      <section aria-labelledby="loc-h" className="grid gap-2">
        <h2 id="loc-h" className="font-serif text-xl font-semibold">
          {w('locationHeading')}
        </h2>
        <p>{w('locationExplain')}</p>
        <Button variant="outline" onClick={askLocation} disabled={gpsState === 'asking'} className="justify-self-start">
          <MapPin aria-hidden="true" className="size-5" />
          {w('shareLocation')}
        </Button>
        <output className="block" aria-live="polite">
          {gpsState === 'ok' && gps ? `${w('locationOk')} ${Math.round(gps.accuracy_m)} m.` : ''}
          {gpsState === 'denied' ? w('locationDenied') : ''}
        </output>
      </section>

      <div className="grid gap-1">
        <Button
          variant="outline"
          aria-pressed={speakForMe}
          aria-describedby="sfm-help"
          onClick={() => setSpeakForMe((v) => !v)}
          className={cn('justify-self-start', speakForMe && 'bg-ink text-paper hover:bg-ink-soft')}
        >
          {w('speakForMe')}
        </Button>
        <p id="sfm-help" className="text-sm text-ink-soft">
          {w('speakForMeHelp')}
        </p>
      </div>

      <Button type="submit" size="lg" className="w-full sm:w-auto sm:justify-self-start">
        {w('submit')}
      </Button>
    </form>
  )
}

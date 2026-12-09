import { MapPin } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type Ref, type RefObject } from 'react'
import { PrivacyNotice } from '@/components/AiMeta'
import { StepList } from '@/components/bulletin/StepList'
import { CharCounter } from '@/components/CharCounter'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { useW, type WKey } from '@/lib/witnessStrings'
import { clip, formatCoords, MAX_CHARS, type Gps, type Photo } from './helpers'
import { PhotoField } from './PhotoField'
import { OUTLINE, Panel, PRIMARY, StepHeading } from './ui'
import { VoiceCapture } from './VoiceCapture'

const STEP_KEYS: WKey[] = ['step1', 'step2', 'step3', 'step4']
const STEP_IDS = ['what-h', 'photo-h', 'loc-h', 'review-h']

export type ReportFormProps = {
  onSubmit: (e: FormEvent) => void
  /** Queue notice and saved drafts, shown above the steps. */
  queue: ReactNode
  error: WKey | null
  errorRef: Ref<HTMLParagraphElement>
  voice: { recording: boolean; seconds: number; transcribing: boolean; note: WKey | null; onToggle: () => void }
  text: string
  textRef: RefObject<HTMLTextAreaElement | null>
  onText: (value: string) => void
  onSample: () => void
  photo: Photo | null
  onPhoto: (file: File | undefined) => void
  onRemovePhoto: () => void
  gps: Gps | null
  gpsState: 'idle' | 'asking' | 'ok' | 'denied'
  onAskLocation: () => void
  speakForMe: boolean
  onToggleSpeak: () => void
}

function Section({
  i,
  current,
  title,
  headingRef,
  onEnter,
  onMove,
  className,
  children,
}: {
  i: number
  current: number
  title: string
  headingRef: (el: HTMLHeadingElement | null) => void
  onEnter: () => void
  onMove: (to: number) => void
  className?: string
  children: ReactNode
}) {
  const { w } = useW()
  const id = STEP_IDS[i]
  return (
    <section
      aria-labelledby={id}
      onFocusCapture={onEnter}
      data-step={i + 1}
      // Phones: one decision per screen. Wider screens: every step stays on the page.
      className={cn('grid content-start gap-3.5', current !== i && 'max-sm:hidden', className)}
    >
      <StepHeading n={i + 1} id={id} headingRef={headingRef}>
        {title}
      </StepHeading>
      <Panel className="grid gap-4">{children}</Panel>
      <div className="flex gap-2 sm:hidden">
        {i > 0 && (
          <Button variant="outline" size="lg" className={cn('flex-1', OUTLINE)} onClick={() => onMove(i - 1)}>
            {w('back')}
          </Button>
        )}
        {i < STEP_KEYS.length - 1 && (
          <Button size="lg" className={cn('flex-1', PRIMARY)} onClick={() => onMove(i + 1)}>
            {w('next')}
          </Button>
        )}
      </div>
    </section>
  )
}

/** The witness report as a numbered dispatch form: 01 What's happening · 02 Photo · 03 Location · 04 Review. */
export function ReportForm(p: ReportFormProps) {
  const { w } = useW()
  const [current, setCurrent] = useState(0)
  const [moved, setMoved] = useState(0)
  const headings = useRef<(HTMLHeadingElement | null)[]>([])
  // An empty report sends the phone view back to step 01, where the text box is.
  useEffect(() => {
    if (p.error === 'needText') setCurrent(0)
  }, [p.error])
  // After Next / Back, focus the new step's heading so screen readers hear where they are.
  useEffect(() => {
    if (moved) headings.current[current]?.focus()
  }, [moved, current])

  const move = (to: number) => {
    setCurrent(to)
    setMoved((n) => n + 1)
  }
  const section = (i: number, title: string, children: ReactNode, className?: string) => (
    <Section
      i={i}
      className={className}
      current={current}
      title={title}
      headingRef={(el) => {
        headings.current[i] = el
      }}
      onEnter={() => setCurrent(i)}
      onMove={move}
    >
      {children}
    </Section>
  )

  return (
    <form onSubmit={p.onSubmit} aria-labelledby="witness-h" className="grid gap-6">
      <header className="grid gap-3">
        <p className="label-caps text-muted">{w('ticketKicker')}</p>
        <h1 id="witness-h" className="font-serif text-lead font-normal text-ink">
          {w('title')}
        </h1>
        <p className="max-w-[60ch] text-dek text-muted">{w('intro')}</p>
        <PrivacyNotice id="input-privacy" />
      </header>

      {p.queue}

      {p.error && (
        <p
          ref={p.errorRef}
          tabIndex={-1}
          role="alert"
          className="rounded-[2px] border-2 border-ink border-l-8 border-l-st-revoked bg-surface p-4 text-lg font-semibold text-ink"
        >
          {w(p.error)}
        </p>
      )}

      <StepList steps={STEP_KEYS.map((k) => w(k))} current={current} label={w('stepsLabel')} />

      <div className="grid gap-8 desk:grid-cols-12 desk:items-start desk:gap-x-8">
        <div className="grid content-start gap-8 desk:col-span-8">
        {section(
          0,
          w('step1'),
          <>
            <p className="label-caps text-muted">{w('voiceHeading')}</p>
            <VoiceCapture {...p.voice} describedBy="input-privacy" />
            <div className="grid gap-2">
              <label htmlFor="report-text" className="font-serif text-card text-ink">
                {w('transcriptLabel')}
              </label>
              <p id="report-help" className="text-sm text-muted">
                {w('transcriptHelp')}
              </p>
              <Textarea
                ref={p.textRef}
                id="report-text"
                value={p.text}
                maxLength={MAX_CHARS}
                rows={6}
                aria-describedby="report-help report-count input-privacy"
                onChange={(e) => p.onText(e.target.value)}
                className="border-[1.5px] border-ink bg-paper"
              />
              <CharCounter id="report-count" used={p.text.length} max={MAX_CHARS} label={w('charsLeft')} />
              <Button variant="outline" className={cn('justify-self-start', OUTLINE)} onClick={p.onSample}>
                {w('trySample')}
              </Button>
            </div>
          </>,
        )}

        {section(1, w('photoHeading'), <PhotoField photo={p.photo} onPhoto={p.onPhoto} onRemove={p.onRemovePhoto} />)}

        {section(
          2,
          w('locationHeading'),
          <>
            <p className="text-[15px] text-body">{w('locationExplain')}</p>
            <Button
              variant="outline"
              size="lg"
              onClick={p.onAskLocation}
              disabled={p.gpsState === 'asking'}
              className={cn('justify-self-start', OUTLINE)}
            >
              <MapPin aria-hidden="true" className="size-5" />
              {w('shareLocation')}
            </Button>
            <output className="block" aria-live="polite">
              {p.gpsState === 'ok' && p.gps ? `${w('locationOk')} ${Math.round(p.gps.accuracy_m)} m.` : ''}
              {p.gpsState === 'denied' ? w('locationDenied') : ''}
            </output>
            {p.gpsState === 'ok' && p.gps && (
              <p className="border-t border-rule pt-2 font-mono text-xs uppercase tracking-[0.04em] text-muted">{formatCoords(p.gps.lat, p.gps.lng, p.gps.accuracy_m)}</p>
            )}
          </>,
        )}

        </div>

        {section(
          3,
          w('step4'),
          <>
            <p className="text-[15px] text-body">{w('reviewIntro')}</p>
            <dl className="grid border-t border-ink">
              {([
                [w('step1'), p.text.trim() ? clip(p.text, 140) : w('reviewNoText'), false],
                [w('step2'), p.photo ? w('reviewPhotoAdded') : w('reviewNoPhoto'), false],
                [w('step3'), p.gps ? formatCoords(p.gps.lat, p.gps.lng, p.gps.accuracy_m) : w('reviewNoLocation'), Boolean(p.gps)],
              ] as [string, string, boolean][]).map(([k, v, mono], i) => (
                <div key={i} className="grid grid-cols-[2rem_1fr] gap-x-3 border-b border-rule py-[7px] text-sm">
                  <dt className="font-mono text-[0.6875rem] font-medium tracking-[0.08em] text-ink">
                    <span aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                    <span className="sr-only">{k}</span>
                  </dt>
                  <dd className={cn('min-w-0 break-words', mono && 'font-mono text-xs')}>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="grid gap-1">
              <Button
                variant="outline"
                aria-pressed={p.speakForMe}
                aria-describedby="sfm-help"
                onClick={p.onToggleSpeak}
                className={cn('justify-self-start', OUTLINE, p.speakForMe && 'bg-ink text-paper hover:bg-ink')}
              >
                {w('speakForMe')}
              </Button>
              <p id="sfm-help" className="text-sm text-muted">
                {w('speakForMeHelp')}
              </p>
            </div>
            <Button type="submit" size="lg" className={cn('min-h-16 w-full text-xl', PRIMARY)}>
              {w('submit')}
            </Button>
          </>,
          'desk:col-span-4',
        )}
      </div>
    </form>
  )
}

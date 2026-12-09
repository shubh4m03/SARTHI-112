import { useEffect, useRef, useState } from 'react'
import { AiMetaLine } from '@/components/AiMeta'
import { Footnotes } from '@/components/bulletin/Footnotes'
import { statusStripe } from '@/components/bulletin/Stamp'
import { Ticket } from '@/components/bulletin/Ticket'
import { EvidencePanel } from '@/components/EvidencePanel'
import { FieldRows, FirstAidCard, PriorityChip, ScriptPanel, Warnings } from '@/components/Incident'
import { Call112 } from '@/components/Layout'
import { Button } from '@/components/ui/button'
import { ApiError, witnessApi, type AnalyzeResponse, type IncidentCard, type VerificationCheck } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useW } from '@/lib/witnessStrings'
import { buildEvidence, useClaimChecks } from './evidence'
import { cardStamp, formatClock, formatElapsed, ticketId } from './helpers'
import { responderUrl, ResponderLink } from './ResponderLink'
import { ShareToBulletin } from './ShareToBulletin'
import { OUTLINE, PRIMARY, StepHeading } from './ui'

/** Golden-hour timer: calm count since the report, no flashing, not announced every second. */
function GoldenTimer({ startedAt }: { startedAt: number }) {
  const { w } = useW()
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 border-t border-rule pt-2">
      <span className="label-caps text-muted">{w('timeSince')}</span>
      <span role="timer" aria-live="off" className="font-mono text-2xl font-medium tabular-nums">
        {formatElapsed(now - startedAt)}
      </span>
    </p>
  )
}

function Question({ card, onAnswer, busy }: { card: IncidentCard; onAnswer: (a: 'yes' | 'no' | 'not_sure') => void; busy: boolean }) {
  const { w, lang } = useW()
  const q = card.clarifying_question
  const ref = useRef<HTMLHeadingElement>(null)
  const qid = q?.id
  useEffect(() => {
    if (qid) ref.current?.focus()
  }, [qid])
  if (!q) return null
  return (
    <section
      aria-labelledby="q-h"
      className="grid gap-4 rounded-[2px] border-2 border-ink border-l-8 border-l-st-unconfirmed bg-surface p-[18px]"
    >
      <h2 id="q-h" ref={ref} tabIndex={-1} className="label-caps text-muted outline-none">
        {w('question')}
      </h2>
      <p lang={lang} className="font-serif text-story text-ink">
        {q.text[lang]}
      </p>
      <div className="grid grid-cols-3 gap-2">
        <Button size="lg" className={PRIMARY} disabled={busy} onClick={() => onAnswer('yes')}>
          {w('yes')}
        </Button>
        <Button size="lg" variant="outline" className={OUTLINE} disabled={busy} onClick={() => onAnswer('no')}>
          {w('no')}
        </Button>
        <Button size="lg" variant="outline" className={OUTLINE} disabled={busy} onClick={() => onAnswer('not_sure')}>
          {w('notSure')}
        </Button>
      </div>
    </section>
  )
}

export type ResultProps = {
  data: AnalyzeResponse
  transcript: string
  photoUrl: string | null
  startedAt: number
  speakForMe: boolean
  /** A queued draft sent later: show when it was captured and when it was analyzed. */
  times?: { capturedAt: string; analyzedAt: Date }
  onUpdate: (card: IncidentCard, token: string) => void
  onReset: () => void
}

/** The incident card as a ticket, with footnoted sources, the operator script and Call 112 beside it. */
export function Result({ data, transcript, photoUrl, startedAt, speakForMe, times, onUpdate, onReset }: ResultProps) {
  const { w, wk } = useW()
  const card = data.card
  const [selected, setSelected] = useState<VerificationCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [closedNote, setClosedNote] = useState(false)
  const [clarifyErr, setClarifyErr] = useState(false)
  // The responder link belongs to one analysis token; a new answer makes it stale.
  const [link, setLink] = useState<{ token: string; cardId: string } | null>(null)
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

  const detections = data.image_analysis?.detections
  const { notes, claims } = buildEvidence(card, transcript, photoUrl, detections ?? [], w, wk)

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

  const generated = new Date(card.generated_at)
  const qr = link && link.token === data.analysis_token ? responderUrl(link.cardId) : undefined
  const status = cardStamp(card)
  const checks = useClaimChecks(claims)

  return (
    <div className={cn('grid gap-8', speakForMe && 'text-xl')}>
      <header className="grid gap-3">
        <p className="label-caps flex flex-wrap items-baseline gap-2.5 text-muted">
          <span>{w('ticketKicker')}</span>
          {!Number.isNaN(generated.getTime()) && <span className="text-ink">{formatClock(generated)}</span>}
        </p>
        <h1 id="result-h" ref={headingRef} tabIndex={-1} className="font-serif text-lead font-normal text-ink outline-none">
          {w('resultTitle')}
        </h1>
      </header>

      <div className="grid gap-8 desk:grid-cols-12 desk:items-start desk:gap-x-8">
        <div className="grid content-start gap-6 desk:col-span-8 desk:row-start-1">
          {/* The status stripe sits outside the ticket so the perforated edge stays intact. */}
          <div data-testid="ticket-stripe" className={cn('rounded-[2px] border-l-8', statusStripe(status))}>
            <Ticket
              id={ticketId(card)}
              status={status}
              kicker={w('ticketKicker').toLocaleUpperCase('en-IN')}
              title={<span data-testid="incident-type">{wk(`type_${card.incident_type}`, card.incident_type)}</span>}
              checks={checks}
              qrValue={qr}
              qrLabel={w('qrLabel')}
            >
              <div>
                <PriorityChip priority={card.priority} />
              </div>
              <AiMetaLine ai={card.ai} />
              <GoldenTimer startedAt={startedAt} />
              {times && (
                <p data-testid="draft-times" className="font-mono text-xs uppercase tracking-[0.04em] text-muted">
                  {w('capturedAt')} {formatClock(new Date(times.capturedAt))} · {w('analyzedAt')} {formatClock(times.analyzedAt)}
                </p>
              )}
            </Ticket>
          </div>
          <Warnings codes={card.warnings} />
          {closedNote && (
            <output className="block rounded-[2px] border-2 border-ink border-l-8 border-l-st-neutral bg-surface p-4">
              {w('questionClosed')}
            </output>
          )}
          {clarifyErr && (
            <p
              ref={errRef}
              tabIndex={-1}
              role="alert"
              className="rounded-[2px] border-2 border-ink border-l-8 border-l-st-revoked bg-surface p-4 font-semibold text-ink"
            >
              {w('clarifyFailed')}
            </p>
          )}
          <Question card={card} onAnswer={answer} busy={busy} />
        </div>

        <aside className="grid content-start gap-[14px] desk:col-span-4 desk:col-start-9 desk:row-span-2 desk:row-start-1">
          <Call112 className="min-h-16 w-full text-xl" />
          <ScriptPanel script={card.operator_script} speakForMe={speakForMe} />
          <FirstAidCard aid={card.first_aid} />
          {/* key: a new answer means new verified facts, so an old link must be made again */}
          <ResponderLink
            key={data.analysis_token}
            token={data.analysis_token}
            onCreated={(cardId) => setLink({ token: data.analysis_token, cardId })}
          />
          <ShareToBulletin
            key={`bulletin-${data.analysis_token}`}
            token={data.analysis_token}
            cardId={link && link.token === data.analysis_token ? link.cardId : null}
            onCardCreated={(cardId) => setLink({ token: data.analysis_token, cardId })}
          />
          <Button variant="ghost" onClick={onReset} className="justify-self-start underline">
            {w('newReport')}
          </Button>
        </aside>

        <div className="grid content-start gap-8 desk:col-span-8 desk:row-start-2">
          <section aria-labelledby="rows-h" className="grid gap-3">
            <StepHeading n={2} id="rows-h" headingRef={rowsRef}>
              {w('whatWeChecked')}
            </StepHeading>
            <p className="text-sm text-muted">{w('tapRow')}</p>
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
                detections={detections ?? []}
                ai={card.ai}
                onClose={() => setSelected(null)}
              />
            )}
          </section>
          <Footnotes
            notes={notes}
            n={3}
            title={w('notesTitle')}
            headingId="witness-notes-h"
            className="border-t-[3px] border-double border-ink pt-3"
          />
        </div>
      </div>
    </div>
  )
}

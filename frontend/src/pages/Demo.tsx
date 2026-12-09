import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { Stamp, StampGlyph, type StampStatus } from '@/components/bulletin/Stamp'
import { CardChecks, CardTicket, type CardCheck } from '@/components/card/CardTicket'
import { Call112 } from '@/components/Layout'
import { Button } from '@/components/ui/button'
import { startDemo, type CardView, type DemoView } from '@/lib/api'
import { actionStamp, contradicts, useDemoSession } from '@/lib/useDemoSession'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const CONTRADICTS = 'contradicts_active_alert'
const SIMULATED_NOTICE = 'Simulated authority, for demonstration only. In production, bulletins come from NDMA SACHET (CAP).'

const pad = (n: number) => `${String(n).padStart(2, '0')}s`

function Timeline({ demo }: { demo: DemoView | null }) {
  return (
    <ol data-testid="demo-timeline" className="grid list-none border-t-2 border-ink">
      {(demo?.timeline ?? []).map((step, i) => (
        <li
          key={step.at_s}
          data-state={step.state}
          aria-current={step.state === 'current' ? 'step' : undefined}
          className={cn(
            'grid grid-cols-[2rem_3.5rem_1fr] items-baseline gap-2 border-b border-rule py-2.5',
            step.state === 'current' && 'bg-paper-deep font-semibold text-ink',
            step.state === 'upcoming' && 'text-muted',
          )}
        >
          <span className="font-mono text-xs text-ink">{String(i + 1).padStart(2, '0')}</span>
          <b className="font-mono text-sm tabular-nums">{pad(step.at_s)}</b>
          <span lang="en">
            {step.label}
            {step.state === 'done' && <span className="sr-only"> (done)</span>}
            {step.state === 'current' && <span className="sr-only"> (now)</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}

function ActionTicket({ card }: { card: CardView }) {
  const status = actionStamp(card)
  const o = card.official
  const superseded = status === 'SUPERSEDED'
  const original = o?.history.find((h) => h.msg_type === 'Alert')
  const checks: CardCheck[] = o
    ? [
        { key: 'AUTHORITY', text: <span lang="en">{o.sender}</span>, status: 'VERIFIED' },
        { key: 'AREA', text: <span lang="en">{o.area_desc}</span>, status: 'VERIFIED' },
        { key: 'LATEST', text: <span lang="en">{`v${o.version} · ${o.instruction}`}</span>, status },
      ]
    : []
  return (
    <CardTicket
      id={card.id}
      url={`${window.location.origin}/c/${encodeURIComponent(card.id)}`}
      kicker="Demo card · simulated"
      status={status}
      issuedAt={card.created_at}
      expiresAt={card.expire_at}
    >
      <div data-testid="demo-action-stamp" data-status={status}>
        <Stamp key={status} status={status} size="lg" />
      </div>
      {o && (
        <div className="grid gap-1">
          {superseded && original && (
            <p lang="en" className="text-muted line-through">
              {original.headline}
            </p>
          )}
          <h2 lang="en" className="font-serif text-story text-ink">
            {superseded ? `Replaced by: ${o.headline}` : o.headline}
          </h2>
        </div>
      )}
      <CardChecks checks={checks} />
    </CardTicket>
  )
}

function ForwardTicket({ card }: { card: CardView }) {
  const { tk } = useI18n()
  const claim = card.claim_fields.find((f) => f.field === 'direction')?.claim
  const instruction = card.claim_fields.find((f) => f.field === 'claimed_instruction')?.claim
  const conflict = contradicts(card)
  const status: StampStatus = conflict ? 'CONFLICT' : 'UNCONFIRMED'
  return (
    <CardTicket
      id={card.id}
      url={`${window.location.origin}/c/${encodeURIComponent(card.id)}`}
      kicker="Forwarded message · simulated, unverified"
      status={status}
      issuedAt={card.created_at}
      expiresAt={card.expire_at}
      revealId={false}
    >
      <div data-testid="demo-forward-stamp" data-status={status}>
        <Stamp status={status} size="lg" />
      </div>
      <h3 lang="en" className="font-serif text-story text-ink">
        “SIMULATED forward: {claim ?? 'all clear'}, {instruction ?? 'return home to Zone A'}”
      </h3>
      {conflict && (
        // The most dangerous rumour (it relaxes a live order): the strongest warning. Never animated.
        <p
          data-testid="demo-contradiction"
          className="flex items-start gap-2 rounded-[2px] border-2 border-l-8 border-st-conflict bg-surface p-3 text-lg font-semibold text-st-conflict"
        >
          <StampGlyph status="CONFLICT" className="mt-1" />
          {tk(`reason_${CONTRADICTS}`)}
        </p>
      )}
      <Call112 className="w-full" />
    </CardTicket>
  )
}

function liveMessage(action: CardView | null): string {
  if (!action) return ''
  const status = actionStamp(action)
  if (status === 'SUPERSEDED') return `Card status changed: superseded. New instruction: ${action.official?.headline ?? ''}`
  return status === 'VERIFIED' ? 'Card status: verified, official order active.' : `Card status: ${status.toLowerCase()}.`
}

/** Demo page: starts a demo session and polls it, showing the tickets and timeline as they change. */
export default function Demo() {
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [failed, setFailed] = useState(false)
  const s = useDemoSession(sessionId)

  const start = async () => {
    setStarting(true)
    setFailed(false)
    try {
      const { session_id } = await startDemo()
      setSessionId(session_id)
    } catch {
      setFailed(true)
    } finally {
      setStarting(false)
    }
  }

  const conflict = s.forward !== null && contradicts(s.forward)
  return (
    <div className="grid gap-6">
      <p
        data-testid="demo-simulated"
        className="rounded-[2px] border-2 border-dashed border-ink bg-surface px-4 py-3 font-semibold text-ink"
      >
        <span aria-hidden="true">⚠ </span>
        {SIMULATED_NOTICE}
      </p>
      <header className="grid gap-2">
        <SectionLabel as="p">Demo · simulated authority · about 30 s</SectionLabel>
        <h1 className="font-serif text-4xl text-ink">Watch an instruction get revoked</h1>
        <p className="max-w-prose text-ink-soft">
          A simulated authority issues an order, then replaces it 12 seconds later. At 24 seconds an unverified “all clear” forward
          tries to relax it. Nothing here is real, and no AI is used.
        </p>
      </header>

      {!sessionId && (
        <div className="grid justify-items-start gap-2">
          <Button size="lg" onClick={() => void start()} disabled={starting} data-testid="demo-start">
            Start the simulated demo
          </Button>
          {failed && <p role="alert">The demo could not start. Try again in a minute. In an emergency, call 112.</p>}
        </div>
      )}

      {/* Always mounted so screen readers announce each change once. */}
      <output aria-live="polite" data-testid="demo-polite" className="sr-only">
        {liveMessage(s.action)}
      </output>
      <p aria-live="assertive" data-testid="demo-assertive" className="sr-only">
        {conflict ? `Conflict: an unverified "all clear" contradicts the official order. Do not act on it or forward it.` : ''}
      </p>

      {sessionId && (
        <div className="grid gap-8 desk:grid-cols-12 desk:gap-x-8">
          <div className="grid min-w-0 content-start gap-6 desk:col-span-7">
            {s.action ? <ActionTicket card={s.action} /> : <output>Loading the simulated card…</output>}
            {s.forward && <ForwardTicket card={s.forward} />}
          </div>
          <aside aria-labelledby="demo-tl" className="grid content-start gap-4 desk:col-span-5">
            <SectionLabel id="demo-tl">Timeline</SectionLabel>
            <Timeline demo={s.demo} />
            {s.demo && (
              <p className="text-sm">
                Open this card on a second phone with the QR on the card, or this link:{' '}
                <Link data-testid="demo-card-link" className="font-mono underline" to={`/c/${encodeURIComponent(s.demo.action_card_id)}`}>
                  /c/{s.demo.action_card_id}
                </Link>
                . Both update together.
              </p>
            )}
            {s.gone && <p>This demo session has ended.</p>}
            {(s.finished || s.gone) && (
              <Button variant="outline" onClick={() => void start()} disabled={starting} data-testid="demo-again">
                <RefreshCw aria-hidden="true" className="size-4" />
                Run again
              </Button>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}

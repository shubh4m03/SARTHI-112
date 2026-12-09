import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { SectionLabel, Stamp, statusStripe, type StampStatus } from '@/components/bulletin'
import { cn } from '@/lib/utils'
import { Moderation } from '@/components/console/Moderation'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { ApiError, consoleApi, type ChainState, type OfficialView, type Severity } from '@/lib/api'

// SIMULATED issuing-authority console (demo). English only: it is an operator tool, not a public screen.

const TOKEN_KEY = 'consoleToken'
const SEVERITIES: Severity[] = ['Extreme', 'Severe', 'Moderate', 'Minor']

// Console states drawn as rubber stamps (glyph + words, never colour alone). The words stay the
// chain state itself. Stamps never animate here: this is alert and operator text.
const STATE_STAMP: Record<ChainState, StampStatus> = {
  ACTIVE: 'VERIFIED',
  UPDATED: 'SUPERSEDED',
  CANCELLED: 'REVOKED',
  EXPIRED: 'EXPIRED',
  UPCOMING: 'CORROBORATED',
}

function StateBadge({ state }: { state: ChainState }) {
  // Inset a little so the tilted frame never touches the column edge.
  return <Stamp status={STATE_STAMP[state]} label={state} animate={false} className="m-1" />
}

/** "2026-12-10 00:14 UTC" in mono, or the raw string if it does not parse. */
function deskTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

function errorText(err: unknown): string {
  const code = err instanceof ApiError ? err.code : 'server'
  if (code === 'unauthorized') return 'Token not accepted.'
  if (code === 'conflict') return 'This alert is already cancelled.'
  if (code === 'not-found') return 'Alert not found.'
  if (code === 'invalid') return 'Check the form values.'
  return 'Request failed. Try again.'
}

const selectCls = 'min-h-14 w-full rounded-[2px] border border-field bg-surface px-3 text-lg text-ink'
const dangerOutline = 'border-st-revoked text-st-revoked hover:bg-paper-deep'

function ChainCard({
  chain,
  token,
  onDone,
}: {
  chain: OfficialView
  token: string
  onDone: (msg: string) => void
}) {
  const [headline, setHeadline] = useState('')
  const [instruction, setInstruction] = useState('')
  const [severity, setSeverity] = useState<Severity | ''>('')
  const [extend, setExtend] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [note, setNote] = useState('')
  // Focus handoff: the button that was clicked unmounts, so move focus somewhere useful.
  const [focusTo, setFocusTo] = useState<'note' | 'trigger' | 'heading' | null>(null)
  const noteRef = useRef<HTMLInputElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!focusTo) return
    const el = { note: noteRef, trigger: triggerRef, heading: headingRef }[focusTo].current
    if (el) {
      el.focus()
      setFocusTo(null)
    }
  }, [focusTo])
  const id = chain.chain_id
  const closed = chain.state === 'CANCELLED'

  async function update(e: FormEvent) {
    e.preventDefault()
    try {
      const extendHours = Number(extend)
      await consoleApi.update(token, id, {
        ...(headline.trim() && { headline: headline.trim() }),
        ...(instruction.trim() && { instruction: instruction.trim() }),
        ...(severity && { severity }),
        ...(extendHours > 0 && { extend_hours: extendHours }),
      })
      setHeadline('')
      setInstruction('')
      setSeverity('')
      setExtend('')
      onDone(`Update issued for ${id}.`)
    } catch (err) {
      onDone(errorText(err))
    }
  }

  async function cancel() {
    try {
      await consoleApi.cancel(token, id, note.trim() || 'Cancelled by issuing authority.')
      setConfirming(false)
      setFocusTo('heading')
      onDone(`Cancel issued for ${id}.`)
    } catch (err) {
      onDone(errorText(err))
    }
  }

  return (
    <li
      className={cn(
        'grid gap-4 rounded-[2px] border-[1.5px] border-l-8 border-ink bg-surface px-[18px] pb-[18px] pt-4',
        statusStripe(STATE_STAMP[chain.state]),
      )}
      data-testid="desk-slip"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="font-mono text-xs uppercase tracking-[0.06em] text-muted">
          Simulated authority · <span className="text-ink">{id}</span>
        </p>
        <StateBadge state={chain.state} />
      </div>
      <h2 ref={headingRef} tabIndex={-1} className="font-serif text-story font-normal outline-none">
        {chain.headline}
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 border-t border-rule font-mono text-sm">
        <dt className="label-caps border-b border-rule py-1.5 text-muted">Version</dt>
        <dd className="border-b border-rule py-1.5">v{chain.version}</dd>
        <dt className="label-caps border-b border-rule py-1.5 text-muted">Severity</dt>
        <dd className="border-b border-rule py-1.5">{chain.severity}</dd>
        {chain.changed_at && (
          <>
            <dt className="label-caps border-b border-rule py-1.5 text-muted">Changed</dt>
            <dd className="border-b border-rule py-1.5">{deskTime(chain.changed_at)}</dd>
          </>
        )}
      </dl>
      {!closed && (
        <form onSubmit={update} className="grid gap-4 border-t-2 border-ink pt-4" aria-label={`Issue update for ${id}`}>
          <div className="grid gap-1.5">
            <Label htmlFor={`h-${id}`}>New headline (optional)</Label>
            <Input id={`h-${id}`} className="border-field" value={headline} maxLength={300} onChange={(e) => setHeadline(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`i-${id}`}>New instruction (optional)</Label>
            <Textarea
              id={`i-${id}`}
              className="min-h-24 border-field"
              rows={2}
              value={instruction}
              maxLength={1000}
              onChange={(e) => setInstruction(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`s-${id}`}>Severity</Label>
              <select id={`s-${id}`} className={selectCls} value={severity} onChange={(e) => setSeverity(e.target.value as Severity | '')}>
                <option value="">Keep current</option>
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`x-${id}`}>Extend by hours</Label>
              <Input
                id={`x-${id}`}
                className="border-field font-mono"
                type="number"
                min={0}
                max={72}
                inputMode="decimal"
                value={extend}
                onChange={(e) => setExtend(e.target.value)}
              />
            </div>
          </div>
          <Button type="submit" className="justify-self-start">
            Issue UPDATE
          </Button>
        </form>
      )}
      {!closed && !confirming && (
        <Button
          ref={triggerRef}
          variant="outline"
          className={`justify-self-start ${dangerOutline}`}
          onClick={() => {
            setConfirming(true)
            setFocusTo('note')
          }}
        >
          Cancel this alert…
        </Button>
      )}
      {!closed && confirming && (
        <div className="grid gap-3 rounded-[2px] border-2 border-l-8 border-st-revoked bg-paper p-4">
          <Label htmlFor={`n-${id}`}>Cancellation note shown to the public</Label>
          <Input ref={noteRef} id={`n-${id}`} className="border-field" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={cancel}>
              Confirm CANCEL
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setConfirming(false)
                setFocusTo('trigger')
              }}
            >
              Keep alert
            </Button>
          </div>
        </div>
      )}
    </li>
  )
}

export default function Console() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '')
  const [draft, setDraft] = useState('')
  const [chains, setChains] = useState<OfficialView[] | null>(null)
  const [status, setStatus] = useState('')
  const [tab, setTab] = useState<'chains' | 'moderation'>('chains')

  const load = useCallback(async (tok: string) => {
    try {
      setChains(await consoleApi.list(tok))
    } catch (err) {
      setChains(null)
      setStatus(errorText(err))
      if (err instanceof ApiError && err.code === 'unauthorized') {
        sessionStorage.removeItem(TOKEN_KEY)
        setToken('')
      }
    }
  }, [])

  useEffect(() => {
    if (token) void load(token)
  }, [token, load])

  function signIn(e: FormEvent) {
    e.preventDefault()
    const tok = draft.trim()
    if (!tok) return
    sessionStorage.setItem(TOKEN_KEY, tok)
    setDraft('')
    setStatus('')
    setToken(tok)
  }

  async function done(msg: string) {
    setStatus(msg)
    await load(token)
  }

  async function reset() {
    try {
      const r = await consoleApi.reset(token)
      await done(`Demo data restored (${r.chains} alerts).`)
    } catch (err) {
      setStatus(errorText(err))
    }
  }

  return (
    // Operator tool, English only: lang="en" so screen readers do not read it with a hi/pa voice.
    <section lang="en" aria-labelledby="console-title" className="grid gap-8">
      <header className="grid gap-2">
        <p className="label-caps flex flex-wrap items-center gap-2.5 text-muted">
          <span className="rounded-[2px] border-[1.5px] border-ink px-2 py-0.5 text-ink">Simulated</span>
          <span>Demo desk · Not a real authority system</span>
        </p>
        <h1 id="console-title" className="font-serif text-lead font-normal">
          Issuing authority console (simulated)
        </h1>
        <p className="max-w-[60ch] text-dek text-muted">
          Issue an UPDATE or CANCEL for an alert. Every shared card that points at the alert changes within seconds.
          This desk is a demonstration: it is not connected to any government or emergency service.
        </p>
      </header>
      {/* Empty status leaves the grid flow (sr-only), so no blank band sits under the header rule. */}
      <output className="block font-semibold empty:sr-only">{status}</output>
      {!token ? (
        <form onSubmit={signIn} className="grid max-w-md gap-4 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
          <SectionLabel as="p" n={1} className="mb-0">
            Operator access
          </SectionLabel>
          <Label htmlFor="console-token">Console token</Label>
          <Input
            id="console-token"
            type="password"
            autoComplete="off"
            className="border-field font-mono"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button type="submit" className="justify-self-start">
            Open console
          </Button>
        </form>
      ) : (
        <div className="grid gap-6">
          <nav aria-label="Console sections" className="flex flex-wrap gap-2">
            <Button variant={tab === 'chains' ? 'primary' : 'outline'} aria-pressed={tab === 'chains'} onClick={() => setTab('chains')}>
              Alert chains
            </Button>
            <Button
              variant={tab === 'moderation' ? 'primary' : 'outline'}
              aria-pressed={tab === 'moderation'}
              onClick={() => setTab('moderation')}
            >
              Moderation
            </Button>
          </nav>
          {tab === 'moderation' ? (
            <Moderation token={token} chains={chains} onStatus={setStatus} />
          ) : (
        <div className="grid gap-8 desk:grid-cols-12 desk:items-start desk:gap-x-8">
          <aside
            aria-label="Desk controls"
            className="grid content-start gap-3 rounded-[2px] border-2 border-ink bg-surface p-[18px] desk:col-span-4 desk:col-start-9 desk:row-start-1"
          >
            <SectionLabel as="p" n={1} className="mb-0">
              Desk controls
            </SectionLabel>
            <p className="font-mono text-sm text-muted">
              {chains ? `${String(chains.length).padStart(2, '0')} ALERT CHAINS ON THE DESK` : 'LOADING DESK'}
            </p>
            {chains && chains.length > 0 && (
              <table className="w-full border-collapse border-t-[3px] border-ink text-sm [border-top-style:double]">
                <caption className="sr-only">Desk ledger</caption>
                <thead>
                  <tr className="label-caps text-left text-muted">
                    <th scope="col" className="border-b border-rule py-1.5 font-medium">
                      Chain
                    </th>
                    <th scope="col" className="border-b border-rule py-1.5 text-right font-medium">
                      Ver.
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {chains.map((c) => (
                    <tr key={c.chain_id}>
                      <td className="break-all border-b border-rule py-1.5 font-mono">{c.chain_id}</td>
                      <td className="border-b border-rule py-1.5 text-right font-mono font-medium">v{c.version}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={reset}>
                Reset demo data
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  sessionStorage.removeItem(TOKEN_KEY)
                  setToken('')
                  setChains(null)
                }}
              >
                Sign out
              </Button>
            </div>
          </aside>
          {chains && (
            <div className="grid min-w-0 content-start desk:col-span-8 desk:row-start-1">
              <SectionLabel as="p" n={2}>
                Alert chains
              </SectionLabel>
              <ul aria-label="Alert chains" className="grid gap-4">
                {chains.map((c) => (
                  <ChainCard key={c.chain_id} chain={c} token={token} onDone={done} />
                ))}
              </ul>
            </div>
          )}
        </div>
          )}
        </div>
      )}
    </section>
  )
}

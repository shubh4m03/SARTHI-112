import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { ApiError, consoleApi, type ChainState, type OfficialView, type Severity } from '@/lib/api'

// Issuing-authority console (demo). English only: it is an operator tool, not a public screen.

const TOKEN_KEY = 'consoleToken'
const SEVERITIES: Severity[] = ['Extreme', 'Severe', 'Moderate', 'Minor']

const STATE_STYLE: Record<ChainState, { symbol: string; cls: string }> = {
  ACTIVE: { symbol: '✓', cls: 'text-st-verified border-st-verified' },
  UPDATED: { symbol: '↻', cls: 'text-st-user border-st-user' },
  CANCELLED: { symbol: '⊘', cls: 'text-st-cancelled border-st-cancelled' },
  EXPIRED: { symbol: '⌛', cls: 'text-st-missing border-st-missing' },
  UPCOMING: { symbol: '◷', cls: 'text-st-corroborated border-st-corroborated' },
}

function StateBadge({ state }: { state: ChainState }) {
  const s = STATE_STYLE[state]
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border-2 bg-surface px-2.5 py-0.5 text-sm font-semibold ${s.cls}`}>
      <span aria-hidden="true">{s.symbol}</span>
      {state}
    </span>
  )
}

function errorText(err: unknown): string {
  const code = err instanceof ApiError ? err.code : 'server'
  if (code === 'unauthorized') return 'Token not accepted.'
  if (code === 'conflict') return 'This alert is already cancelled.'
  if (code === 'not-found') return 'Alert not found.'
  if (code === 'invalid') return 'Check the form values.'
  return 'Request failed. Try again.'
}

const inputCls = 'min-h-12 w-full rounded-lg border-2 border-line bg-surface px-3 text-base'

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
    <li className="certificate grid gap-4 rounded-[var(--radius-card)] p-5">
      <div className="flex flex-wrap items-center gap-2">
        <StateBadge state={chain.state} />
        <span className="text-sm text-ink-soft">
          {id} · v{chain.version} · {chain.severity}
        </span>
      </div>
      <h2 ref={headingRef} tabIndex={-1} className="font-serif text-xl font-semibold outline-none">
        {chain.headline}
      </h2>
      {!closed && (
        <form onSubmit={update} className="grid gap-3" aria-label={`Issue update for ${id}`}>
          <div className="grid gap-1">
            <label htmlFor={`h-${id}`} className="font-semibold">
              New headline (optional)
            </label>
            <input id={`h-${id}`} className={inputCls} value={headline} maxLength={300} onChange={(e) => setHeadline(e.target.value)} />
          </div>
          <div className="grid gap-1">
            <label htmlFor={`i-${id}`} className="font-semibold">
              New instruction (optional)
            </label>
            <textarea
              id={`i-${id}`}
              className={`${inputCls} py-2`}
              rows={2}
              value={instruction}
              maxLength={1000}
              onChange={(e) => setInstruction(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1">
              <label htmlFor={`s-${id}`} className="font-semibold">
                Severity
              </label>
              <select id={`s-${id}`} className={inputCls} value={severity} onChange={(e) => setSeverity(e.target.value as Severity | '')}>
                <option value="">Keep current</option>
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1">
              <label htmlFor={`x-${id}`} className="font-semibold">
                Extend by hours
              </label>
              <input
                id={`x-${id}`}
                className={inputCls}
                type="number"
                min={0}
                max={72}
                inputMode="decimal"
                value={extend}
                onChange={(e) => setExtend(e.target.value)}
              />
            </div>
          </div>
          <Button type="submit">Issue UPDATE</Button>
        </form>
      )}
      {!closed && !confirming && (
        <Button
          ref={triggerRef}
          variant="danger"
          onClick={() => {
            setConfirming(true)
            setFocusTo('note')
          }}
        >
          Cancel this alert…
        </Button>
      )}
      {!closed && confirming && (
        <div className="grid gap-2 rounded-xl border-2 border-st-conflict p-3">
          <label htmlFor={`n-${id}`} className="font-semibold">
            Cancellation note shown to the public
          </label>
          <input ref={noteRef} id={`n-${id}`} className={inputCls} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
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
    <section lang="en" aria-labelledby="console-title" className="grid gap-6">
      <div className="grid gap-2">
        <h1 id="console-title" className="font-serif text-3xl font-semibold">
          Issuing authority console (demo)
        </h1>
        <p className="text-ink-soft">
          Issue an UPDATE or CANCEL for an alert. Every shared card that points at the alert changes within seconds.
        </p>
      </div>
      <output className="block min-h-6 font-semibold">{status}</output>
      {!token ? (
        <form onSubmit={signIn} className="grid max-w-md gap-3">
          <label htmlFor="console-token" className="font-semibold">
            Console token
          </label>
          <input
            id="console-token"
            type="password"
            autoComplete="off"
            className={inputCls}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button type="submit">Open console</Button>
        </form>
      ) : (
        <>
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
          {chains && (
            <ul className="grid gap-4 lg:grid-cols-2">
              {chains.map((c) => (
                <ChainCard key={c.chain_id} chain={c} token={token} onDone={done} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

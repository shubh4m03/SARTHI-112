import { useCallback, useEffect, useState } from 'react'
import { Moderation } from '@/components/console/Moderation'
import { Button } from '@/components/ui/button'
import { ApiError, consoleApi, type OfficialView } from '@/lib/api'
import { ChainsTab } from '@/components/console/ChainsTab'
import { ConsoleSignIn } from '@/components/console/ConsoleSignIn'
import { errorText } from '@/components/console/consoleErrors'

// SIMULATED issuing-authority console (demo). English only: it is an operator tool, not a public screen.

const IDLE_MS = 30 * 60 * 1000

/** SIMULATED authority console: sign-in, then the desk; the token is kept in memory only. */
export default function Console() {
  // Token lives in React state only: never in storage, gone on reload or sign-out.
  const [token, setToken] = useState('')
  const signOut = useCallback(() => setToken(''), [])
  if (!token) return <ConsoleSignIn onSignedIn={setToken} />
  return <Desk token={token} onSignOut={signOut} />
}

function Desk({ token, onSignOut }: { token: string; onSignOut: () => void }) {
  const [chains, setChains] = useState<OfficialView[] | null>(null)
  const [status, setStatus] = useState('')
  const [tab, setTab] = useState<'chains' | 'moderation'>('chains')

  // Auto sign-out after 30 minutes without input.
  useEffect(() => {
    let timer = window.setTimeout(onSignOut, IDLE_MS)
    const bump = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(onSignOut, IDLE_MS)
    }
    const events = ['pointerdown', 'keydown', 'scroll'] as const
    events.forEach((ev) => window.addEventListener(ev, bump, { passive: true }))
    return () => {
      window.clearTimeout(timer)
      events.forEach((ev) => window.removeEventListener(ev, bump))
    }
  }, [onSignOut])

  const load = useCallback(async () => {
    try {
      setChains(await consoleApi.list(token))
    } catch (err) {
      setChains(null)
      setStatus(errorText(err))
      if (err instanceof ApiError && err.code === 'unauthorized') onSignOut()
    }
  }, [token, onSignOut])

  useEffect(() => {
    void load()
  }, [load])

  async function done(msg: string) {
    setStatus(msg)
    await load()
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
    <div lang="en" className="min-h-screen">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink px-4 py-3">
        <p id="console-title" className="font-mono text-sm font-semibold uppercase tracking-[0.06em]">
          SARTHI-112 · Authority Desk (SIMULATED)
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <a href="/" target="_blank" rel="noopener noreferrer" className="underline">
            View public site ↗
          </a>
          <Button variant="ghost" onClick={onSignOut}>
            Sign out
          </Button>
        </div>
      </header>
      <p
        role="note"
        className="border-b border-ink bg-[repeating-linear-gradient(-45deg,var(--color-paper-deep,#eee)_0_10px,transparent_10px_20px)] px-4 py-2 font-mono text-sm font-semibold"
      >
        SIMULATED AUTHORITY, demo only; production uses NDMA SACHET (CAP)
      </p>
    <main aria-labelledby="console-title" className="grid gap-8 p-4">
      <output className="block font-semibold empty:sr-only">{status}</output>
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
            <ChainsTab chains={chains} token={token} onDone={done} onReset={reset} />
          )}
        </div>
    </main>
    </div>
  )
}

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { ApiError, consoleApi } from '@/lib/api'

/** Authority-only sign-in: nothing else renders, and nothing else is fetched, until whoami passes. */
export function ConsoleSignIn({ onSignedIn }: { onSignedIn: (token: string) => void }) {
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const tok = draft.trim()
    if (!tok) return
    setBusy(true)
    try {
      await consoleApi.whoami(tok)
      setDraft('')
      onSignedIn(tok)
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'rate-limited' ? 'Too many attempts. Try later.' : 'Token not accepted.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main lang="en" className="mx-auto grid min-h-screen max-w-md content-center gap-4 p-6">
      <form onSubmit={submit} className="grid gap-4 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
        <h1 className="font-serif text-lead font-normal">Authority sign-in</h1>
        <Label htmlFor="console-token">Console token</Label>
        <Input
          id="console-token"
          type="password"
          autoComplete="off"
          className="border-field font-mono"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button type="submit" className="justify-self-start" disabled={busy}>
          Sign in
        </Button>
        <output className="block font-semibold empty:sr-only">{error}</output>
      </form>
    </main>
  )
}

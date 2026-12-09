import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ApiError, submitHeadline, witnessApi } from '@/lib/api'

type Outcome = 'sent' | 'duplicate' | 'rate-limited' | 'error'

const OUTCOME_TEXT: Record<Outcome, string> = {
  sent: 'Sent for review. It appears only if the authority approves it.',
  duplicate: 'This report was already sent for review.',
  'rate-limited': 'Too many submissions, try again later',
  error: 'Could not send it for review. Your report is unchanged. If anyone is in danger, call 112.',
}

export type ShareToBulletinProps = {
  /** Analysis token of the current result: used to create the card if none exists yet. */
  token: string
  /** Card already created for this token (responder link), if any. */
  cardId: string | null
  onCardCreated?: (cardId: string) => void
}

/**
 * Opt-in (off by default) request to publish an anonymised summary on the public bulletin. The server
 * builds the draft by rules from verified fields only; nothing is public until the authority approves.
 * Independent of Call 112: it never disables or delays anything else on the page.
 */
export function ShareToBulletin({ token, cardId, onCardCreated }: ShareToBulletinProps) {
  const [opted, setOpted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  async function submit() {
    setBusy(true)
    setOutcome(null)
    try {
      let id = cardId
      if (!id) {
        id = (await witnessApi.share(token)).card_id
        onCardCreated?.(id)
      }
      await submitHeadline(id)
      setOutcome('sent')
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'server'
      setOutcome(code === 'conflict' ? 'duplicate' : code === 'rate-limited' ? 'rate-limited' : 'error')
    } finally {
      setBusy(false)
    }
  }

  const done = outcome === 'sent' || outcome === 'duplicate'
  return (
    <div data-testid="share-bulletin" lang="en" className="grid gap-3 rounded-[2px] border-[1.5px] border-ink bg-surface p-4">
      <label className="flex items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          data-testid="share-bulletin-opt"
          className="mt-1 size-5 shrink-0 accent-ink"
          checked={opted}
          disabled={done}
          onChange={(e) => setOpted(e.target.checked)}
        />
        <span>Share an anonymised summary to the public bulletin after review by the authority.</span>
      </label>
      {opted && !done && (
        <Button variant="outline" className="justify-self-start border-2" onClick={submit} disabled={busy}>
          {busy ? 'Sending…' : 'Send for review'}
        </Button>
      )}
      <output
        data-testid="share-bulletin-status" className="block text-sm font-semibold text-ink empty:hidden">
        {outcome ? OUTCOME_TEXT[outcome] : ''}
      </output>
    </div>
  )
}

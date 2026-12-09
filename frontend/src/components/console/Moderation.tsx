import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { Stamp, type StampStatus } from '@/components/bulletin/Stamp'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { ApiError, headlineConsoleApi, type HeadlinePriority, type ModerationItem, type OfficialView } from '@/lib/api'

// SIMULATED authority desk: moderation of community drafts and official headlines. English only.

export const AUTHORITY_LABEL = 'Demo DDMA (SIMULATED)'
const PRIORITIES: HeadlinePriority[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']
const EXPIRY: { min: number; label: string }[] = [
  { min: 30, label: '30 minutes' },
  { min: 120, label: '2 hours' },
  { min: 360, label: '6 hours' },
]
const SELECT =
  'min-h-11 rounded-[2px] border-[1.5px] border-field bg-surface px-3 font-mono text-sm text-ink focus-visible:outline-2'

function errorText(err: unknown): string {
  const code = err instanceof ApiError ? err.code : 'server'
  if (code === 'unauthorized') return 'Token not accepted.'
  if (code === 'not-found') return 'Headline not found.'
  if (code === 'conflict') return 'Already moderated.'
  if (code === 'invalid') return 'Check the form values.'
  return 'Request failed. Try again.'
}

const CHECK_STAMP: Record<string, StampStatus> = {
  VERIFIED: 'VERIFIED',
  CORROBORATED: 'CORROBORATED',
  USER_CONFIRMED: 'CORROBORATED',
  UNCONFIRMED: 'UNCONFIRMED',
  CONFLICT: 'CONFLICT',
}

function ExpirySelect({ id, value, onChange }: { id: string; value: number; onChange: (v: number) => void }) {
  return (
    <select id={id} className={SELECT} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {EXPIRY.map((x) => (
        <option key={x.min} value={x.min}>
          {x.label}
        </option>
      ))}
    </select>
  )
}

function PendingCard({ item, token, onDone }: { item: ModerationItem; token: string; onDone: (msg: string) => void }) {
  const [expiry, setExpiry] = useState(120)
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function run(fn: () => Promise<unknown>, msg: string) {
    setBusy(true)
    setErr('')
    try {
      await fn()
      onDone(msg)
    } catch (e) {
      setErr(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  function reject(e: FormEvent) {
    e.preventDefault()
    const n = note.trim()
    if (!n) {
      setErr('A note is required to reject.')
      return
    }
    void run(() => headlineConsoleApi.reject(token, item.id, n.slice(0, 200)), 'Draft rejected.')
  }

  const hid = `pending-${item.id}`
  return (
    <li data-testid="pending-headline" className="grid gap-3 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
      <p className="label-caps text-muted">
        Community draft · {item.incident_type ?? 'Unknown type'} · {item.priority}
      </p>
      <h3 id={hid} className="font-serif text-2xl font-normal leading-tight text-ink">
        {item.title}
      </h3>
      {item.summary && <p className="text-sm text-ink">{item.summary}</p>}
      <p className="font-mono text-xs uppercase text-muted">Locality: {item.locality_text}</p>
      {item.draft_checks.length > 0 && (
        <ul aria-label="Draft checks" className="grid border-t-[3px] border-double border-ink">
          {item.draft_checks.map((c) => (
            <li key={c.field} className="flex items-center justify-between gap-3 border-b border-rule py-1.5 text-sm">
              <span className="font-mono uppercase">{c.field}</span>
              <Stamp status={CHECK_STAMP[c.status] ?? 'NEEDS_REVIEW'} label={c.status} size="xs" animate={false} tilt={false} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <Label htmlFor={`${hid}-exp`}>Expires after</Label>
          <ExpirySelect id={`${hid}-exp`} value={expiry} onChange={setExpiry} />
        </div>
        <Button
          disabled={busy}
          onClick={() => void run(() => headlineConsoleApi.approve(token, item.id, expiry), 'Headline approved and published.')}
          aria-describedby={hid}
        >
          Approve
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => setRejecting((v) => !v)} aria-expanded={rejecting}>
          Reject…
        </Button>
      </div>
      {rejecting && (
        <form onSubmit={reject} className="grid gap-2">
          <Label htmlFor={`${hid}-note`}>Reason for rejecting (required)</Label>
          <Textarea id={`${hid}-note`} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          <Button type="submit" variant="outline" disabled={busy} className="justify-self-start">
            Confirm reject
          </Button>
        </form>
      )}
      {err && (
        <p role="alert" className="font-semibold text-st-revoked">
          {err}
        </p>
      )}
    </li>
  )
}

function OfficialForm({
  token,
  chains,
  onDone,
}: {
  token: string
  chains: OfficialView[] | null
  onDone: (msg: string) => void
}) {
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [locality, setLocality] = useState('')
  const [priority, setPriority] = useState<HeadlinePriority>('HIGH')
  const [expiry, setExpiry] = useState(120)
  const [chain, setChain] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim() || !locality.trim()) {
      setErr('Title and locality are required.')
      return
    }
    setBusy(true)
    setErr('')
    try {
      await headlineConsoleApi.postOfficial(token, {
        title: title.trim(),
        summary: summary.trim(),
        locality_text: locality.trim(),
        priority,
        expires_in_min: expiry,
        linked_chain_id: chain || null,
      })
      setTitle('')
      setSummary('')
      setLocality('')
      setChain('')
      onDone('Official headline published.')
    } catch (e2) {
      setErr(errorText(e2))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      onSubmit={submit}
      aria-labelledby="official-form-h"
      className="grid gap-3 rounded-[2px] border-2 border-ink bg-surface p-[18px]"
    >
      <h3 id="official-form-h" className="font-serif text-2xl font-normal">
        Post official headline
      </h3>
      <p className="label-caps text-muted">Issued as {AUTHORITY_LABEL}</p>
      <Label htmlFor="off-title">Title (max 120)</Label>
      <Input id="off-title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      <Label htmlFor="off-summary">Summary (max 280)</Label>
      <Textarea id="off-summary" maxLength={280} value={summary} onChange={(e) => setSummary(e.target.value)} />
      <Label htmlFor="off-locality">Locality (max 80)</Label>
      <Input id="off-locality" maxLength={80} value={locality} onChange={(e) => setLocality(e.target.value)} />
      <div className="flex flex-wrap gap-4">
        <div className="grid gap-1">
          <Label htmlFor="off-priority">Priority</Label>
          <select
            id="off-priority"
            className={SELECT}
            value={priority}
            onChange={(e) => setPriority(e.target.value as HeadlinePriority)}
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="off-expiry">Expires after</Label>
          <ExpirySelect id="off-expiry" value={expiry} onChange={setExpiry} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="off-chain">Linked alert chain (optional)</Label>
          <select id="off-chain" className={SELECT} value={chain} onChange={(e) => setChain(e.target.value)}>
            <option value="">None</option>
            {(chains ?? []).map((c) => (
              <option key={c.chain_id} value={c.chain_id}>
                {c.chain_id}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Button type="submit" disabled={busy} className="justify-self-start">
        Publish headline
      </Button>
      {err && (
        <p role="alert" className="font-semibold text-st-revoked">
          {err}
        </p>
      )}
    </form>
  )
}

/** The "Moderation" tab: pending community drafts and the official headline form. */
export function Moderation({
  token,
  chains,
  onStatus,
}: {
  token: string
  chains: OfficialView[] | null
  onStatus: (msg: string) => void
}) {
  const [items, setItems] = useState<ModerationItem[] | null>(null)

  const load = useCallback(async () => {
    try {
      setItems((await headlineConsoleApi.list(token, 'PENDING')).items)
    } catch (e) {
      setItems([])
      onStatus(errorText(e))
    }
  }, [token, onStatus])

  useEffect(() => {
    void load()
  }, [load])

  const done = (msg: string) => {
    onStatus(msg)
    void load()
  }

  return (
    <div className="grid gap-8 desk:grid-cols-12 desk:items-start desk:gap-x-8" data-testid="moderation">
      <div className="grid min-w-0 content-start gap-3 desk:col-span-7">
        <SectionLabel as="p" n={2}>
          Pending community drafts
        </SectionLabel>
        <p className="text-sm text-muted">
          Drafts are built by rules from verified fields only. Approving publishes as {AUTHORITY_LABEL}.
        </p>
        {items === null ? (
          <p className="font-mono text-sm text-muted">LOADING DRAFTS</p>
        ) : items.length === 0 ? (
          <p className="font-mono text-sm text-muted">NO PENDING DRAFTS</p>
        ) : (
          <ul aria-label="Pending drafts" className="grid gap-4">
            {items.map((it) => (
              <PendingCard key={it.id} item={it} token={token} onDone={done} />
            ))}
          </ul>
        )}
      </div>
      <div className="min-w-0 desk:col-span-5">
        <OfficialForm token={token} chains={chains} onDone={onStatus} />
      </div>
    </div>
  )
}

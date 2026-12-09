import { Copy, Link2, QrCode } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { witnessApi } from '@/lib/api'
import { useW, type WKey } from '@/lib/witnessStrings'
import { errorKey } from './helpers'

const QrBlock = lazy(() => import('@/components/QrBlock'))

/** Absolute URL of the responder card page for `cardId`. */
export const responderUrl = (cardId: string) => `${window.location.origin}/c/${encodeURIComponent(cardId)}`

/** Make a read-only responder card (24 h) from the current analysis. */
export function ResponderLink({ token, onCreated }: { token: string; onCreated?: (cardId: string) => void }) {
  const { w } = useW()
  const [cardId, setCardId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<WKey | null>(null)
  const [qr, setQr] = useState(false)
  const [copied, setCopied] = useState(false)
  const url = cardId ? responderUrl(cardId) : ''

  async function create() {
    setBusy(true)
    setErr(null)
    try {
      const id = (await witnessApi.share(token)).card_id
      setCardId(id)
      onCreated?.(id)
    } catch (e) {
      setErr(errorKey(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section aria-labelledby="link-h" className="grid gap-3 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
      <h2 id="link-h" className="sr-only">
        {w('createLink')}
      </h2>
      {!cardId && (
        <Button variant="outline" onClick={create} disabled={busy} className="justify-self-stretch border-2">
          <Link2 aria-hidden="true" className="size-5" />
          {w('createLink')}
        </Button>
      )}
      {err && (
        <p role="alert" className="border-l-8 border-st-revoked pl-3 font-semibold">
          {w(err)}
        </p>
      )}
      {cardId && (
        <div className="grid gap-2">
          <output className="block">{w('linkReady')}</output>
          <Link to={`/c/${encodeURIComponent(cardId)}`} className="break-all text-lg font-semibold underline underline-offset-4">
            {w('openLink')}
          </Link>
          <p className="break-all font-mono text-xs text-muted">{url}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="border-2"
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
            <Button variant="outline" className="border-2" onClick={() => setQr((v) => !v)} aria-expanded={qr}>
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

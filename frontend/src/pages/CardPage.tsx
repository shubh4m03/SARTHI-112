import { Copy, QrCode, Share2 } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { WitnessCardSection } from '@/components/Incident'
import { Seal, StatusBadge, VerdictStamp } from '@/components/Status'
import { Button } from '@/components/ui/button'
import type { CardView, OfficialView } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { useLiveCard } from '@/lib/useLiveCard'

const QrBlock = lazy(() => import('@/components/QrBlock'))

function useDate() {
  const { lang } = useI18n()
  const fmt = new Intl.DateTimeFormat(`${lang}-IN`, { dateStyle: 'medium', timeStyle: 'short' })
  return (iso: string) => fmt.format(new Date(iso))
}

function MatchReason({ code }: { code: string }) {
  const { tk } = useI18n()
  const [key, arg] = code.split(':', 2)
  const label = tk(`match_${key}`, key)
  return (
    <li>
      {label}
      {arg && key === 'gps_inside' && ` (${arg} km)`}
      {arg && key !== 'gps_inside' && <span lang="en"> ({arg})</span>}
    </li>
  )
}

function Official({ o }: { o: OfficialView }) {
  const { t, tk } = useI18n()
  const date = useDate()
  return (
    <section aria-labelledby="official-h" className="grid gap-3">
      <h2 id="official-h" className="font-serif text-xl font-semibold">
        {t('officialSays')}
      </h2>
      {o.demo_sample && (
        <p className="rounded-lg border border-dashed border-seal px-3 py-2 text-sm font-semibold text-seal">
          {t('demoSample')}
        </p>
      )}
      {/* Official words are published in English: mark them so screen readers use an English voice. */}
      <p lang="en" className="font-serif text-2xl font-semibold leading-snug">
        {o.headline}
      </p>
      {o.description && (
        <p lang="en" className="text-ink-soft">
          {o.description}
        </p>
      )}
      {o.instruction && (
        <figure className="grid gap-1 border-l-4 border-seal pl-4">
          <figcaption className="text-sm font-semibold uppercase tracking-wide text-ink-soft">
            {t('officialInstruction')}
          </figcaption>
          <blockquote lang="en" className="text-lg font-medium">
            “{o.instruction}”
          </blockquote>
        </figure>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-base">
        <dt className="font-semibold">{t('issuedBy')}</dt>
        <dd lang="en">{o.sender}</dd>
        <dt className="font-semibold">{t('area')}</dt>
        <dd lang="en">{o.area_desc}</dd>
        <dt className="font-semibold">{t('severity')}</dt>
        <dd lang="en">{o.severity}</dd>
        <dt className="font-semibold">{t('expires')}</dt>
        <dd>{date(o.expires)}</dd>
      </dl>
      <section aria-labelledby="history-h" className="grid gap-2">
        <h3 id="history-h" className="font-serif text-lg font-semibold">
          {t('history')}
        </h3>
        <ol className="grid gap-2 border-l-2 border-line pl-4" data-testid="history">
          {o.history.map((h) => (
            <li key={h.identifier} className={h.valid ? '' : 'text-ink-soft line-through'}>
              <span className="font-semibold">{tk(`msg_${h.msg_type}`, h.msg_type)}</span>
              {' · '}
              <time dateTime={h.sent}>{date(h.sent)}</time>
              <br />
              <span lang="en">{h.headline}</span>
              {!h.valid && <span className="sr-only"> ({t('invalidMsg')})</span>}
            </li>
          ))}
        </ol>
      </section>
    </section>
  )
}

function Share({ card }: { card: CardView }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const [qr, setQr] = useState(false)
  const url = `${window.location.origin}/c/${encodeURIComponent(card.id)}`

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'SARTHI-112', url })
        return
      } catch {
        /* user dismissed: fall through to copy */
      }
    }
    await copy()
  }

  return (
    <section aria-labelledby="share-h" className="grid gap-3">
      <h2 id="share-h" className="sr-only">
        {t('share')}
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button onClick={share}>
          <Share2 aria-hidden="true" className="size-5" />
          {t('share')}
        </Button>
        <Button variant="outline" onClick={copy}>
          <Copy aria-hidden="true" className="size-5" />
          {t('copyLink')}
        </Button>
        <Button variant="outline" onClick={() => setQr((v) => !v)} aria-expanded={qr}>
          <QrCode aria-hidden="true" className="size-5" />
          {t('showQr')}
        </Button>
      </div>
      <output className="block text-sm">{copied ? t('copied') : ''}</output>
      {qr && (
        <Suspense fallback={<output>{t('loading')}</output>}>
          <QrBlock url={url} label={t('qrLabel')} />
        </Suspense>
      )}
    </section>
  )
}

export function CardBody({ card, changedAt }: { card: CardView; changedAt: number | null }) {
  const { t, tk } = useI18n()
  const cancelled = card.verdict === 'OFFICIAL_CANCELLED'
  return (
    <article className="certificate relative grid gap-6 overflow-hidden rounded-[var(--radius-card)] p-5 sm:p-8">
      {cancelled && (
        <div
          aria-hidden="true"
          data-testid="cancelled-overlay"
          className="pointer-events-none absolute right-2 top-24 -rotate-12 rounded-lg border-4 border-double border-st-cancelled px-4 py-1 font-serif text-4xl font-black uppercase tracking-widest text-st-cancelled opacity-80 sm:text-5xl"
        >
          {tk('verdict_OFFICIAL_CANCELLED')}
        </div>
      )}
      <header className="flex items-center gap-4">
        <Seal />
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-seal">SARTHI-112</p>
          <h1 id="card-title" tabIndex={-1} className="font-serif text-3xl font-semibold outline-none">
            {t('cardTitle')}
          </h1>
        </div>
      </header>

      {changedAt !== null && (
        <p className="rounded-xl border-2 border-st-user bg-surface p-3 font-semibold text-st-user" data-testid="updated-banner">
          <span aria-hidden="true">↻ </span>
          {t('updatedBanner')}
        </p>
      )}

      {card.verdict && <VerdictStamp verdict={card.verdict} className="justify-self-start" />}

      {card.risk && (
        <section aria-labelledby="todo-h" className="grid gap-2 rounded-xl border-2 border-ink bg-surface p-4">
          <h2 id="todo-h" className="font-serif text-xl font-semibold">
            {t('whatToDo')}
          </h2>
          <p className="text-lg font-semibold">{tk(`action_${card.risk.action}`)}</p>
          <ul className="list-disc pl-6">
            {card.risk.reasons.map((r) => (
              <li key={r}>{tk(`reason_${r}`, r)}</li>
            ))}
          </ul>
        </section>
      )}

      {card.official && <Official o={card.official} />}

      {card.match_reasons.length > 0 && (
        <section aria-labelledby="why-h" className="grid gap-2">
          <h2 id="why-h" className="font-serif text-lg font-semibold">
            {t('whyMatched')}
          </h2>
          <ul className="list-disc pl-6">
            {card.match_reasons.map((r) => (
              <MatchReason key={r} code={r} />
            ))}
          </ul>
        </section>
      )}

      {card.claim_fields.length > 0 && (
        <section aria-labelledby="claims-h" className="grid gap-2">
          <h2 id="claims-h" className="font-serif text-lg font-semibold">
            {t('claimsTitle')}
          </h2>
          <ul className="grid gap-2">
            {card.claim_fields.map((f) => (
              <li key={f.field} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-3">
                <span lang="en" className="font-semibold">
                  {f.field}
                </span>
                <span lang="en">{f.claim}</span>
                <StatusBadge status={f.status} />
                <span lang="en" className="w-full text-sm text-ink-soft">
                  {f.reason}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {card.kind === 'witness' && card.witness && <WitnessCardSection card={card.witness} expireAt={card.expire_at} />}

      {card.kind === 'check' && <p className="text-sm text-ink-soft">{t('liveNote')}</p>}
      <Share card={card} />
    </article>
  )
}

export default function CardPage() {
  const { id = '' } = useParams()
  const { t, tk } = useI18n()
  const live = useLiveCard(id)
  const focused = useRef(false)

  const card = live.state === 'ok' ? live.card : null
  const changedAt = live.state === 'ok' ? live.changedAt : null

  useEffect(() => {
    if (card && !focused.current) {
      focused.current = true
      document.getElementById('card-title')?.focus()
    }
  }, [card])

  // Announce authority changes: assertive only when the alert is cancelled, polite otherwise.
  // The version number makes every authority change a new text, so a second UPDATE with the
  // same verdict is still announced (live regions only speak when their text changes).
  const announcement =
    card && changedAt !== null && card.verdict
      ? `${t('updatedBanner')} ${tk(`verdict_${card.verdict}`)}. ${card.official?.headline ?? ''} (v${card.official?.version ?? 0})`
      : ''
  const urgent = card?.verdict === 'OFFICIAL_CANCELLED'

  return (
    <div className="grid gap-4">
      <div className="sr-only" aria-live="polite">
        {urgent ? '' : announcement}
      </div>
      <div className="sr-only" aria-live="assertive">
        {urgent ? announcement : ''}
      </div>
      {live.state === 'loading' && <output>{t('loading')}</output>}
      {(live.state === 'not-found' || live.state === 'error') && (
        <section aria-labelledby="gone-h" className="grid gap-4">
          <h1 id="gone-h" className="font-serif text-3xl font-semibold">
            {live.state === 'not-found' ? t('linkExpired') : t('errGeneric')}
          </h1>
          <Link to="/check" className="text-lg font-semibold underline">
            {t('checkAnother')}
          </Link>
        </section>
      )}
      {card && <CardBody card={card} changedAt={changedAt} />}
      {card && (
        <Link to="/check" className="justify-self-start py-3 text-lg font-semibold underline">
          {t('checkAnother')}
        </Link>
      )}
    </div>
  )
}

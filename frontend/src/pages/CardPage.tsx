import { Copy, QrCode, Share2, TriangleAlert, WifiOff } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { AiBusyBanner, AiMetaLine } from '@/components/AiMeta'
import { EvidenceGraph } from '@/components/EvidenceGraph'
import { WitnessCardSection } from '@/components/Incident'
import { Call112 } from '@/components/Layout'
import { Seal, StatusBadge, VerdictStamp } from '@/components/Status'
import { Button } from '@/components/ui/button'
import type { CardView, OfficialView } from '@/lib/api'
import { classifyIncident } from '@/lib/classify'
import { firstAidFor } from '@/lib/firstaid'
import { useI18n, type Lang } from '@/lib/i18n'
import { useLiveCard } from '@/lib/useLiveCard'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { useW } from '@/lib/witnessStrings'
import type { BusyCheckState } from '@/pages/Check'

const QrBlock = lazy(() => import('@/components/QrBlock'))

function useDate() {
  const { lang } = useI18n()
  const fmt = new Intl.DateTimeFormat(`${lang}-IN`, { dateStyle: 'medium', timeStyle: 'short' })
  return (iso: string) => fmt.format(new Date(iso))
}

/** "HH:MM" today; date and time when the last check was on another day (cards live 24 h). */
export function formatVerified(ms: number, lang: Lang): string {
  const d = new Date(ms)
  const today = d.toDateString() === new Date().toDateString()
  const opts: Intl.DateTimeFormatOptions = today
    ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
    : { dateStyle: 'medium', timeStyle: 'short' }
  return new Intl.DateTimeFormat(`${lang}-IN`, opts).format(d)
}

/** Offline notice. A polite live region that is always mounted, so it speaks once per transition. */
function OfflineNotice({ offline, verifiedAt }: { offline: boolean; verifiedAt: number | null }) {
  const { t, lang } = useI18n()
  return (
    <output aria-live="polite" data-testid="offline-region" className="block">
      {offline && (
        <span
          data-testid="offline-notice"
          className="flex items-center gap-2 rounded-xl border-2 border-dashed border-ink bg-surface p-3 font-semibold text-ink"
        >
          <WifiOff aria-hidden="true" className="size-5 shrink-0" />
          {verifiedAt === null ? t('offlineNoticeUnknown') : t('offlineNotice').replace('{time}', formatVerified(verifiedAt, lang))}
        </span>
      )}
    </output>
  )
}

const CONTRADICTS = 'contradicts_active_alert'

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

function History({ o }: { o: OfficialView }) {
  const { t, tk } = useI18n()
  const date = useDate()
  // The list is the record and the default. The graph is a decorative companion: always beside
  // the list on wide screens, opt-in on narrow ones, and the list never hides.
  const [view, setView] = useState<'list' | 'graph'>('list')
  return (
    <section aria-labelledby="history-h" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="history-h" className="font-serif text-lg font-semibold">
          {t('history')}
        </h3>
        <fieldset className="flex gap-1 lg:hidden">
          <legend className="sr-only">{t('historyView')}</legend>
          {(['list', 'graph'] as const).map((v) => (
            <Button key={v} variant={view === v ? 'primary' : 'outline'} aria-pressed={view === v} onClick={() => setView(v)}>
              {v === 'list' ? t('viewList') : t('viewGraph')}
            </Button>
          ))}
        </fieldset>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-start">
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
        <div data-view={view} className={cn('lg:block', view === 'graph' ? 'block' : 'hidden')}>
          <EvidenceGraph history={o.history} />
        </div>
      </div>
    </section>
  )
}

function Official({ o }: { o: OfficialView }) {
  const { t } = useI18n()
  const date = useDate()
  const reduced = useReducedMotion()
  const [firstHeadline] = useState(o.headline)
  // A replaced headline slides in (keyed, so each new text remounts). The first one never moves.
  const swapped = !reduced && o.headline !== firstHeadline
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
      <p
        key={o.headline}
        lang="en"
        data-testid="official-headline"
        className={cn('font-serif text-2xl font-semibold leading-snug', swapped && 'headline-swap')}
      >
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
      <History o={o} />
    </section>
  )
}

/**
 * The AI check was busy, so nothing was read or matched: fail closed. Generic safe advice, Call 112,
 * and (only from the user's own words, on this phone) the curated first-aid card. Never claims a check.
 */
function BusyGuidance({ ownText }: { ownText: string | null }) {
  const { t, lang } = useI18n()
  const { w, wk } = useW()
  const type = ownText ? classifyIncident(ownText) : 'UNKNOWN'
  const aid = type === 'UNKNOWN' ? null : firstAidFor(type, lang)
  return (
    <>
      <AiBusyBanner />
      <section aria-labelledby="todo-h" data-tone="urgent" className="grid gap-3 rounded-xl border-2 border-st-conflict bg-surface p-4">
        <h2 id="todo-h" className="font-serif text-xl font-semibold">
          {t('whatToDo')}
        </h2>
        <p data-testid="busy-guidance" className="text-lg font-semibold">
          {t('busyGuidance')}
        </p>
        <Call112 className="min-h-16 w-full text-xl" />
      </section>
      {aid && (
        <section aria-labelledby="busy-aid-h" className="grid gap-2 rounded-xl border border-line bg-surface p-4">
          <h2 id="busy-aid-h" className="font-serif text-xl font-semibold">
            {w('firstAid')}
          </h2>
          <p className="text-sm font-semibold">{w('offlineTitle')}</p>
          <p>
            {w('offlineGuess')}: <span data-testid="busy-type">{wk(`type_${type}`, type)}</span>
          </p>
          <ol className="list-decimal grid gap-1 pl-6 text-lg" lang={lang} data-testid="busy-first-aid">
            {aid.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <p className="text-sm text-ink-soft" lang={lang}>
            {aid.attribution}
          </p>
        </section>
      )}
    </>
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

export function CardBody({
  card,
  changedAt,
  offline = false,
  ownText = null,
}: {
  card: CardView
  changedAt: number | null
  /** The status can't be re-checked: it is shown greyed, under a "Can't re-check offline" badge. */
  offline?: boolean
  /** The user's own words, kept on this phone, for offline guidance when the AI check was busy. */
  ownText?: string | null
}) {
  const { t, tk } = useI18n()
  // AI check busy (quota, outage, daily cap): fail closed. Never shows a verdict the AI did not reach.
  const busy = card.kind === 'check' && card.ai?.busy === true
  const verdict = busy ? 'CANNOT_CHECK' : card.verdict
  const cancelled = verdict === 'OFFICIAL_CANCELLED'
  const reduced = useReducedMotion()
  // Revocation moment: when polling sees the authority change the alert, the stamp slams in
  // (250 ms, once per authority version). Only the stamp moves; Call 112 never animates.
  const slam = changedAt !== null && !reduced
  const stampKey = `${verdict}-${card.official?.version ?? 0}`
  // Greyed with a filter, not opacity: grayscale keeps luminance, so text contrast stays >= 4.5:1.
  const stale = offline && 'grayscale'
  const contradicts = card.risk?.reasons.includes(CONTRADICTS) ?? false
  return (
    <article className="certificate relative grid gap-6 overflow-hidden rounded-[var(--radius-card)] p-5 sm:p-8">
      {cancelled && (
        <div
          key={stampKey}
          aria-hidden="true"
          data-testid="cancelled-overlay"
          className={cn(
            'pointer-events-none absolute right-2 top-24 -rotate-12 rounded-lg border-4 border-double border-st-cancelled px-4 py-1 font-serif text-4xl font-black uppercase tracking-widest text-st-cancelled opacity-80 sm:text-5xl',
            slam && 'stamp-slam',
          )}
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

      {verdict && (
        <div className="flex flex-wrap items-center gap-3">
          <VerdictStamp key={stampKey} verdict={verdict} className={cn(slam && 'stamp-slam', stale)} />
          {offline && <StatusBadge status="UNVERIFIABLE_OFFLINE" />}
        </div>
      )}
      {!verdict && offline && (
        <div className="justify-self-start">
          <StatusBadge status="UNVERIFIABLE_OFFLINE" />
        </div>
      )}
      <AiMetaLine ai={card.kind === 'witness' ? card.witness?.ai : card.ai} />

      {busy && <BusyGuidance ownText={ownText} />}

      {!busy && card.risk && (
        <section
          aria-labelledby="todo-h"
          data-tone={card.risk.tone}
          className={cn(
            'grid gap-2 rounded-xl border-2 bg-surface p-4',
            card.risk.tone === 'urgent' ? 'border-st-conflict' : 'border-ink',
            stale,
          )}
        >
          <h2 id="todo-h" className="font-serif text-xl font-semibold">
            {t('whatToDo')}
          </h2>
          {contradicts && (
            // The forward claims a live alert is over: the one thing to read first.
            <p
              data-testid="contradiction"
              className="flex items-start gap-2 rounded-lg border-2 border-st-conflict bg-surface p-3 text-lg font-bold text-st-conflict"
            >
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
              {tk(`reason_${CONTRADICTS}`)}
            </p>
          )}
          <p className="text-lg font-semibold">{tk(`action_${card.risk.action}`)}</p>
          <ul className="list-disc pl-6">
            {card.risk.reasons
              .filter((r) => r !== CONTRADICTS)
              .map((r) => (
                <li key={r}>{tk(`reason_${r}`, r)}</li>
              ))}
          </ul>
        </section>
      )}

      {!busy && card.official && <Official o={card.official} />}

      {!busy && card.match_reasons.length > 0 && (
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

      {!busy && card.claim_fields.length > 0 && (
        <section aria-labelledby="claims-h" className="grid gap-2">
          <h2 id="claims-h" className="font-serif text-lg font-semibold">
            {t('claimsTitle')}
          </h2>
          <ul className={cn('grid gap-2', stale)}>
            {card.claim_fields.map((f) => (
              <li key={f.field} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-3">
                <span lang="en" className="font-semibold">
                  {f.field}
                </span>
                {f.field === 'hazard' && tk(`hazard_${f.claim}`) ? (
                  <span>{tk(`hazard_${f.claim}`)}</span>
                ) : (
                  <span lang="en">{f.claim}</span>
                )}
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
  // Set by the Check page only when the AI check was busy; stays in this tab's history, never sent.
  const routeState = useLocation().state as Partial<BusyCheckState> | null
  const ownText = typeof routeState?.ownText === 'string' ? routeState.ownText : null
  const live = useLiveCard(id)
  const focused = useRef(false)

  const card = live.state === 'ok' ? live.card : null
  const changedAt = live.state === 'ok' ? live.changedAt : null
  const offline = live.state === 'ok' && live.offline
  const verifiedAt = live.state === 'ok' ? live.verifiedAt : null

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
      <OfflineNotice offline={offline} verifiedAt={verifiedAt} />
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
      {card && <CardBody card={card} changedAt={changedAt} offline={offline} ownText={ownText} />}
      {card && (
        <Link to="/check" className="justify-self-start py-3 text-lg font-semibold underline">
          {t('checkAnother')}
        </Link>
      )}
    </div>
  )
}

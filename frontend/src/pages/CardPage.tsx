import { Copy, QrCode, RefreshCw, Share2, WifiOff } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { AiBusyBanner, AiMetaLine } from '@/components/AiMeta'
import { FootnoteRef, Footnotes, footnoteNumber, type Footnote, type FootnoteKind } from '@/components/bulletin/Footnotes'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { Stamp, StampGlyph, statusStripe, type StampStatus } from '@/components/bulletin/Stamp'
import { CardMeshLine } from '@/components/card/CardMeshLine'
import { CardChecks, CardTicket, type CardCheck } from '@/components/card/CardTicket'
import { useC } from '@/components/card/strings'
import { EvidenceGraph } from '@/components/EvidenceGraph'
import { WitnessCardSection } from '@/components/Incident'
import { Call112 } from '@/components/Layout'
import { StatusBadge } from '@/components/Status'
import { Button } from '@/components/ui/button'
import type { CardView, OfficialView, Verdict } from '@/lib/api'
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
          className="flex items-center gap-3 rounded-[2px] border-2 border-dashed border-ink bg-surface px-4 py-3 font-semibold text-ink"
        >
          <WifiOff aria-hidden="true" className="size-5 shrink-0" />
          {verifiedAt === null ? t('offlineNoticeUnknown') : t('offlineNotice').replace('{time}', formatVerified(verifiedAt, lang))}
        </span>
      )}
    </output>
  )
}

const CONTRADICTS = 'contradicts_active_alert'

/** Verdict to rubber stamp. The stamp words are always the verdict's own words. */
const VERDICT_STAMP: Record<Verdict, StampStatus> = {
  OFFICIAL_ACTIVE: 'VERIFIED',
  OFFICIAL_UPDATED: 'VERIFIED',
  OFFICIAL_CANCELLED: 'REVOKED',
  OFFICIAL_EXPIRED: 'EXPIRED',
  OFFICIAL_UPCOMING: 'CORROBORATED',
  NO_OFFICIAL_MATCH: 'UNCONFIRMED',
  CANNOT_CHECK: 'NEEDS_REVIEW',
}

/**
 * The verdict as a tilted rubber stamp (SVG frame + glyph + words). The wrapper carries the test id
 * and the revocation / offline classes (stamp-slam, grayscale); revoked and expired never draw.
 */
function VerdictMark({ verdict, className }: { verdict: Verdict; className?: string }) {
  const { tk } = useI18n()
  return (
    <div data-testid="verdict-stamp" data-verdict={verdict} className={cn('inline-block', className)}>
      <Stamp status={VERDICT_STAMP[verdict]} label={tk(`verdict_${verdict}`, verdict)} size="lg" />
    </div>
  )
}

const NOTE_KIND: Record<string, FootnoteKind> = {
  official_alert: 'bulletin',
  registry: 'bulletin',
  gps: 'gps',
  image: 'photo',
  text: 'transcript',
  voice: 'transcript',
}

const noteIdFor = (field: string) => `claim-${field.replace(/[^a-z0-9_-]/gi, '-')}`

/**
 * Evidence notes, one per claim that has a source: the claim's superscript links here. The note
 * names its source (bulletin, words, GPS, photo) and shows what the card actually holds for it.
 */
function claimNotes(card: CardView, tk: (k: string, fallback?: string) => string): Footnote[] {
  const o = card.official
  const gps = card.match_reasons.find((r) => r.startsWith('gps_inside:'))
  return card.claim_fields
    .filter((f) => f.sources.length > 0)
    .map((f) => {
      const kinds = f.sources.map((src) => NOTE_KIND[src] ?? 'other')
      const quote = typeof f.evidence.quote === 'string' && f.evidence.quote ? f.evidence.quote : null
      const kind: FootnoteKind = kinds.includes('bulletin') && o ? 'bulletin' : quote ? 'transcript' : kinds[0]
      const labels = f.sources.map((src) => tk(`source_${src}`, src)).join(' · ')
      const title =
        kind === 'bulletin' && o ? (
          <span lang="en">{o.headline}</span>
        ) : kind === 'transcript' && quote ? (
          <span lang="en">“{quote}”</span>
        ) : (
          labels
        )
      const meta =
        kind === 'bulletin' && o
          ? `${o.chain_id} · v${o.version} · ${labels}`
          : kind === 'gps' && gps
            ? `${gps.split(':')[1]} km · ${labels}`
            : labels
      return { id: noteIdFor(f.field), kind, title, meta, detail: kind === 'bulletin' && o ? <p lang="en" className="text-sm text-ink-soft">{o.sender}</p> : undefined }
    })
}

function MatchReason({ code }: { code: string }) {
  const { tk } = useI18n()
  const [key, arg] = code.split(':', 2)
  const label = tk(`match_${key}`, key)
  return (
    <li className="border-b border-rule py-2">
      {label}
      {arg && key === 'gps_inside' && <span className="font-mono text-sm"> ({arg} km)</span>}
      {arg && key !== 'gps_inside' && <span lang="en" className="font-mono text-sm"> ({arg})</span>}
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
        <SectionLabel as="h3" id="history-h" rule={false}>
          {t('history')}
        </SectionLabel>
        <fieldset className="flex gap-1 desk:hidden">
          <legend className="sr-only">{t('historyView')}</legend>
          {(['list', 'graph'] as const).map((v) => (
            <Button key={v} variant={view === v ? 'primary' : 'outline'} aria-pressed={view === v} onClick={() => setView(v)}>
              {v === 'list' ? t('viewList') : t('viewGraph')}
            </Button>
          ))}
        </fieldset>
      </div>
      <div className="grid gap-4 desk:grid-cols-[1fr_auto] desk:items-start">
        <ol className="grid border-l-2 border-ink" data-testid="history">
          {o.history.map((h) => (
            <li key={h.identifier} className={cn('border-b border-rule py-2 pl-4', !h.valid && 'text-ink-soft line-through')}>
              <span className="label-caps">{tk(`msg_${h.msg_type}`, h.msg_type)}</span>
              {' · '}
              <time dateTime={h.sent} className="font-mono text-sm">
                {date(h.sent)}
              </time>
              <span className="block font-mono text-xs text-muted">{h.identifier}</span>
              <span lang="en">{h.headline}</span>
              {!h.valid && <span className="sr-only"> ({t('invalidMsg')})</span>}
            </li>
          ))}
        </ol>
        <div data-view={view} className={cn('desk:block', view === 'graph' ? 'block' : 'hidden')}>
          <EvidenceGraph history={o.history} />
        </div>
      </div>
    </section>
  )
}

function Official({ o, n, status }: { o: OfficialView; n: number; status: StampStatus }) {
  const { t } = useI18n()
  const date = useDate()
  const reduced = useReducedMotion()
  const [firstHeadline] = useState(o.headline)
  // A replaced headline slides in (keyed, so each new text remounts). The first one never moves.
  const swapped = !reduced && o.headline !== firstHeadline
  return (
    <section aria-labelledby="official-h" className="grid content-start">
      <SectionLabel n={n} id="official-h">
        {t('officialSays')}
      </SectionLabel>
      {/* The reference lead: 2px ink panel, 10px status stripe on the left. */}
      <div className={cn('grid gap-4 rounded-[2px] border-2 border-l-[10px] border-ink bg-surface px-6 pb-6 pt-[22px]', statusStripe(status))}>
      {o.demo_sample && (
        <p className="justify-self-start rounded-[2px] border border-dashed border-ink px-2.5 py-1 font-mono text-xs uppercase tracking-[0.06em] text-ink">
          {t('demoSample')}
        </p>
      )}
      {/* Official words are published in English: mark them so screen readers use an English voice. */}
      <p
        key={o.headline}
        lang="en"
        data-testid="official-headline"
        className={cn('font-serif text-lead', swapped && 'headline-swap')}
      >
        {o.headline}
      </p>
      {o.description && (
        <p lang="en" className="max-w-[60ch] text-dek text-muted">
          {o.description}
        </p>
      )}
      {o.instruction && (
        <figure className="grid gap-1 border-l-2 border-ink pl-4">
          <figcaption className="label-caps text-muted">{t('officialInstruction')}</figcaption>
          <blockquote lang="en" className="font-serif text-story text-ink">
            “{o.instruction}”
          </blockquote>
        </figure>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 border-t border-rule text-[0.9375rem]">
        <dt className="label-caps border-b border-rule py-2 text-ink-soft">{t('issuedBy')}</dt>
        <dd lang="en" className="border-b border-rule py-2">
          {o.sender}
        </dd>
        <dt className="label-caps border-b border-rule py-2 text-ink-soft">{t('area')}</dt>
        <dd lang="en" className="border-b border-rule py-2">
          {o.area_desc}
        </dd>
        <dt className="label-caps border-b border-rule py-2 text-ink-soft">{t('severity')}</dt>
        <dd lang="en" className="border-b border-rule py-2">
          {o.severity}
        </dd>
        <dt className="label-caps py-2 text-ink-soft">{t('expires')}</dt>
        <dd className="py-2 font-mono text-sm">{date(o.expires)}</dd>
      </dl>
      </div>
      <div className="mt-8">
        <History o={o} />
      </div>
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
      <section aria-labelledby="todo-h" data-tone="urgent" className="grid gap-3 border-t-2 border-ink pt-3">
        <h2 id="todo-h" className="label-caps text-ink">
          {t('whatToDo')}
        </h2>
        <p data-testid="busy-guidance" className="text-lg font-semibold">
          {t('busyGuidance')}
        </p>
        <Call112 className="min-h-16 w-full text-xl" />
      </section>
      {aid && (
        <section aria-labelledby="busy-aid-h" className="grid gap-2 border-t border-ink pt-3">
          <h2 id="busy-aid-h" className="font-serif text-story font-normal text-ink">
            {w('firstAid')}
          </h2>
          <p className="label-caps text-ink-soft">{w('offlineTitle')}</p>
          <p>
            {w('offlineGuess')}: <span data-testid="busy-type">{wk(`type_${type}`, type)}</span>
          </p>
          <ol className="grid list-decimal gap-1 pl-6 text-base marker:font-mono" lang={lang} data-testid="busy-first-aid">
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

function Share({ url }: { url: string }) {
  const { t } = useI18n()
  const { c } = useC()
  const [copied, setCopied] = useState(false)
  const [qr, setQr] = useState(false)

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
    <section aria-labelledby="share-h" className="grid gap-3 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
      <SectionLabel as="h2" id="share-h" className="mb-0">
        {c('cardSide')}
      </SectionLabel>
      <div className="grid gap-2">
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

/** Card content: verdict ticket, checks, official source, footnotes and share; `offline` greys the status. */
export function CardBody({
  card,
  changedAt,
  offline = false,
  ownText = null,
  aside,
}: {
  card: CardView
  changedAt: number | null
  /** Extra side-column content under Share (the card page puts the Mesh mode note here). */
  aside?: ReactNode
  /** The status can't be re-checked: it is shown greyed, under a "Can't re-check offline" badge. */
  offline?: boolean
  /** The user's own words, kept on this phone, for offline guidance when the AI check was busy. */
  ownText?: string | null
}) {
  const { t, tk } = useI18n()
  const { c } = useC()
  const date = useDate()
  // AI check busy (quota, outage, daily cap): fail closed. Never shows a verdict the AI did not reach.
  const busy = card.kind === 'check' && card.ai?.busy === true
  const verdict = busy ? 'CANNOT_CHECK' : card.verdict
  const cancelled = verdict === 'OFFICIAL_CANCELLED'
  const reduced = useReducedMotion()
  // Revocation moment: when polling sees the authority change the alert, the stamp slams in
  // (250 ms, once per authority version) and the replacement ticket slides up (transform and
  // opacity only). Call 112 never animates: a busy ticket, which holds it, never moves.
  const slam = changedAt !== null && !reduced
  const stampKey = `${verdict}-${card.official?.version ?? 0}`
  // The ticket ID decrypts once, on the first ticket only; replacements show it plainly.
  const [firstKey] = useState(stampKey)
  // Greyed with a filter, not opacity: grayscale keeps luminance, so text contrast stays >= 4.5:1.
  const stale = offline && 'grayscale'
  const contradicts = card.risk?.reasons.includes(CONTRADICTS) ?? false
  const url = `${window.location.origin}/c/${encodeURIComponent(card.id)}`
  const notes = busy ? [] : claimNotes(card, tk)
  // Numbered sections (01, 02, ...) over the ones this card actually shows.
  const shown = [
    !busy && card.official ? 'official' : null,
    !busy && card.match_reasons.length > 0 ? 'why' : null,
    !busy && card.claim_fields.length > 0 ? 'claims' : null,
    notes.length > 0 ? 'evidence' : null,
  ].filter(Boolean)
  const num = (k: string) => shown.indexOf(k) + 1
  const status = verdict ? VERDICT_STAMP[verdict] : null
  const o = card.official
  // The reference ticket's checks list, only from what the authority actually published.
  const checks: CardCheck[] =
    !busy && o && status
      ? [
          { key: c('checkAuthority'), status, text: <span lang="en">{o.sender}</span> },
          { key: c('checkArea'), status, text: <span lang="en">{o.area_desc}</span> },
          {
            key: c('checkLatest'),
            status,
            text: (
              <span className="font-mono text-[0.8125rem]">
                {tk(`msg_${o.history[o.history.length - 1]?.msg_type ?? ''}`, o.state)} · v{o.version} · {date(o.changed_at)}
              </span>
            ),
          },
        ]
      : []
  return (
    <article className="grid gap-8" data-testid="card-body">
      <header className="grid gap-2">
        <p className="label-caps flex flex-wrap items-baseline gap-2.5 text-muted">
          <span className="text-ink">SARTHI-112</span>
          <span>{card.kind === 'witness' ? c('kindWitness') : c('kindCheck')}</span>
        </p>
        <h1 id="card-title" tabIndex={-1} className="font-serif text-lead font-normal text-ink outline-none">
          {t('cardTitle')}
        </h1>
      </header>

      {changedAt !== null && (
        <p
          className="flex items-start gap-2 rounded-[2px] border-2 border-l-8 border-ink border-l-st-corroborated bg-surface px-4 py-3 font-semibold text-ink"
          data-testid="updated-banner"
        >
          <RefreshCw aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-st-corroborated" />
          {t('updatedBanner')}
        </p>
      )}

      <CardTicket
        key={stampKey}
        id={card.id}
        url={url}
        // The stamp already carries the verdict; the kicker names the kind of card instead of repeating it.
        kicker={`${t('actionCard')} · ${card.kind === 'witness' ? c('kindWitness') : c('kindCheck')}`}
        status={status}
        issuedAt={card.created_at}
        expiresAt={card.expire_at}
        revealId={stampKey === firstKey}
        className={cn(slam && !busy && 'rise-in')}
      >
        {cancelled && (
          <div
            key={stampKey}
            aria-hidden="true"
            data-testid="cancelled-overlay"
            className={cn(
              'pointer-events-none absolute right-6 top-24 -rotate-12 rounded-[2px] border-4 border-double border-st-revoked px-4 py-1 font-mono text-2xl font-medium uppercase tracking-[0.18em] text-st-revoked opacity-80 sm:text-3xl',
              slam && 'stamp-slam',
            )}
          >
            {tk('verdict_OFFICIAL_CANCELLED')}
          </div>
        )}

        {verdict && (
          <div className="flex flex-wrap items-center gap-3">
            <VerdictMark key={stampKey} verdict={verdict} className={cn(slam && 'stamp-slam', stale)} />
            {offline && <StatusBadge status="UNVERIFIABLE_OFFLINE" />}
          </div>
        )}
        {!verdict && offline && (
          <div className="justify-self-start">
            <StatusBadge status="UNVERIFIABLE_OFFLINE" />
          </div>
        )}
        <CardChecks checks={checks} className={stale || undefined} />
        <AiMetaLine ai={card.kind === 'witness' ? card.witness?.ai : card.ai} />

        {busy && <BusyGuidance ownText={ownText} />}

        {!busy && card.risk && (
          <section
            aria-labelledby="todo-h"
            data-tone={card.risk.tone}
            // A ruled newspaper section, not a coloured accent bar: signal colours only ever mean a status.
            className={cn('grid gap-3 border-ink pt-3', card.risk.tone === 'urgent' ? 'border-t-[3px] [border-top-style:double]' : 'border-t', stale)}
          >
            <h2 id="todo-h" className="label-caps text-ink">
              {t('whatToDo')}
            </h2>
            {contradicts && (
              // The forward claims a live alert is over: the one thing to read first. Never animated.
              <p
                data-testid="contradiction"
                className="flex items-start gap-2 rounded-[2px] border-2 border-l-8 border-st-conflict bg-surface p-3 text-lg font-semibold text-st-conflict"
              >
                <StampGlyph status="CONFLICT" className="mt-1" />
                {tk(`reason_${CONTRADICTS}`)}
              </p>
            )}
            <p className="font-serif text-story text-ink">{tk(`action_${card.risk.action}`)}</p>
            <ul className="grid border-t border-rule text-[0.9375rem]">
              {card.risk.reasons
                .filter((r) => r !== CONTRADICTS)
                .map((r) => (
                  <li key={r} className="border-b border-rule py-2">
                    {tk(`reason_${r}`, r)}
                  </li>
                ))}
            </ul>
          </section>
        )}
      </CardTicket>

      <div className="grid gap-10 desk:grid-cols-12 desk:gap-x-8">
        <div className="grid min-w-0 content-start gap-10 desk:col-span-8">
          {!busy && o && <Official o={o} n={num('official')} status={status ?? 'OFFLINE'} />}

          {!busy && card.match_reasons.length > 0 && (
            <section aria-labelledby="why-h" className="grid content-start">
              <SectionLabel n={num('why')} id="why-h">
                {t('whyMatched')}
              </SectionLabel>
              <ul className="grid border-t-2 border-ink">
                {card.match_reasons.map((r) => (
                  <MatchReason key={r} code={r} />
                ))}
              </ul>
            </section>
          )}

          {!busy && card.claim_fields.length > 0 && (
            <section aria-labelledby="claims-h" className="grid content-start">
              <SectionLabel n={num('claims')} id="claims-h">
                {t('claimsTitle')}
              </SectionLabel>
              <ul className={cn('grid border-t-2 border-ink', stale)}>
                {card.claim_fields.map((f) => {
                  const noteId = noteIdFor(f.field)
                  const ref = footnoteNumber(notes, noteId)
                  return (
                    <li key={f.field} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-rule py-3">
                      <span lang="en" className="label-caps min-w-28 text-muted">
                        {f.field}
                      </span>
                      <span className="text-lg font-medium">
                        {f.field === 'hazard' && tk(`hazard_${f.claim}`) ? (
                          <span>{tk(`hazard_${f.claim}`)}</span>
                        ) : (
                          <span lang="en">{f.claim}</span>
                        )}
                        {ref > 0 && <FootnoteRef noteId={noteId} n={ref} />}
                      </span>
                      <StatusBadge status={f.status} />
                      <span lang="en" className="w-full text-sm text-muted">
                        {f.reason}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {notes.length > 0 && <Footnotes notes={notes} n={num('evidence')} className={stale || undefined} />}

          {card.kind === 'witness' && card.witness && <WitnessCardSection card={card.witness} expireAt={card.expire_at} />}

          {card.kind === 'check' && <p className="border-t border-rule pt-3 text-sm text-muted">{t('liveNote')}</p>}
        </div>
        <div className="grid min-w-0 content-start gap-6 desk:col-span-4">
          <Share url={url} />
          {aside}
        </div>
      </div>
    </article>
  )
}

/** Route /c/:id: live card view with offline fallback to the saved copy. */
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
        <section aria-labelledby="gone-h" className="grid max-w-3xl gap-4">
          <p aria-hidden="true" className="label-caps flex gap-2.5 border-t-[3px] border-ink pt-2 text-muted [border-top-style:double]">
            <span className="text-ink">{live.state === 'not-found' ? '404' : 'ERR'}</span>
            <span>{t('cardTitle')}</span>
          </p>
          <h1 id="gone-h" className="font-serif text-lead font-normal text-ink">
            {live.state === 'not-found' ? t('linkExpired') : t('errGeneric')}
          </h1>
          <Link to="/check" className="justify-self-start text-lg font-semibold underline underline-offset-4">
            {t('checkAnother')}
          </Link>
        </section>
      )}
      {card && <CardBody card={card} changedAt={changedAt} offline={offline} ownText={ownText} aside={<CardMeshLine />} />}
      {card && (
        <Link to="/check" className="justify-self-start py-3 text-lg font-semibold underline underline-offset-4">
          {t('checkAnother')}
        </Link>
      )}
    </div>
  )
}

import { RefreshCw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { AiMetaLine } from '@/components/AiMeta'
import { Footnotes } from '@/components/bulletin/Footnotes'
import { WitnessCardSection } from '@/components/Incident'
import { StatusBadge } from '@/components/Status'
import type { CardView } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { BusyGuidance } from './BusyGuidance'
import { CardClaims } from './CardClaims'
import { Official } from './CardOfficial'
import { CardRisk } from './CardRisk'
import { Share } from './CardShare'
import { CardChecks, CardTicket, type CardCheck } from './CardTicket'
import { CardWhyMatched } from './CardWhyMatched'
import { claimNotes } from './claimNotes'
import { useC } from './strings'
import { useDate } from './useDate'
import { VERDICT_STAMP, VerdictMark } from './VerdictMark'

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

        {!busy && card.risk && <CardRisk risk={card.risk} stale={stale} />}
      </CardTicket>

      <div className="grid gap-10 desk:grid-cols-12 desk:gap-x-8">
        <div className="grid min-w-0 content-start gap-10 desk:col-span-8">
          {!busy && o && <Official o={o} n={num('official')} status={status ?? 'OFFLINE'} />}

          {!busy && card.match_reasons.length > 0 && <CardWhyMatched reasons={card.match_reasons} n={num('why')} />}

          {!busy && card.claim_fields.length > 0 && (
            <CardClaims fields={card.claim_fields} notes={notes} n={num('claims')} stale={stale} />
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

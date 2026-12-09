import { RefreshCw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { AiMetaLine } from '@/components/AiMeta'
import { FootnoteRef, Footnotes, footnoteNumber } from '@/components/bulletin/Footnotes'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { StampGlyph } from '@/components/bulletin/Stamp'
import { WitnessCardSection } from '@/components/Incident'
import { StatusBadge } from '@/components/Status'
import type { CardView } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { BusyGuidance } from './BusyGuidance'
import { Official } from './CardOfficial'
import { Share } from './CardShare'
import { CardChecks, CardTicket, type CardCheck } from './CardTicket'
import { claimNotes, noteIdFor } from './claimNotes'
import { MatchReason } from './MatchReason'
import { useC } from './strings'
import { useDate } from './useDate'
import { CONTRADICTS, VERDICT_STAMP, VerdictMark } from './VerdictMark'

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

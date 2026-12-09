import { createContext, useContext } from 'react'
import { istParts } from '@/components/bulletin/time'
import type { TickerItem } from '@/components/bulletin/Ticker'
import type { BulletinHeadline } from '@/data/seedHeadlines'
import type { HeadlinesResponse, HeadlineView } from '@/lib/api'
import type { HeadlinesState } from '@/lib/useHeadlines'

/** Live bulletin state, provided by the Home layout. null outside Home (and in isolated renders). */
export const HeadlinesContext = createContext<HeadlinesState | null>(null)
/** Live headlines state from HeadlinesContext, or null outside Home. */
export const useLiveHeadlines = () => useContext(HeadlinesContext)

const RANK: Record<HeadlineView['priority'], number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
}
export const MAX_STORIES = 4

/** Defensive caps (the server already caps): text is always plain and bounded. */
const cap = (s: string | null | undefined, n: number) => {
  const t = (s ?? '').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

/** Kicker label for a headline: OFFICIAL or community verified by authority. */
export function kindLabel(h: HeadlineView): string {
  return h.kind === 'COMMUNITY' ? 'COMMUNITY · VERIFIED BY AUTHORITY' : 'OFFICIAL'
}

function clock(iso: string): string | null {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : istParts(d).time
}

const cardHref = (h: HeadlineView) => (h.linked_card_id ? `/c/${encodeURIComponent(h.linked_card_id)}` : undefined)

/** One HeadlineView as a bulletin story/lead. Every visible string comes from verified fields. */
export function toBulletin(h: HeadlineView): BulletinHeadline {
  const approved = clock(h.approved_at)
  const until = clock(h.expires_at)
  const authority = cap(h.authority_label, 80)
  const locality = cap(h.locality_text, 80)
  const meta = [
    kindLabel(h),
    authority,
    until && h.status === 'VERIFIED' ? `Valid until ${until}` : '',
    locality,
    h.resolved_by_reporter ? 'Resolved by reporter' : '',
  ].filter(Boolean)
  return {
    id: h.id,
    status: h.status,
    stampLabel: h.kind === 'COMMUNITY' && h.status === 'VERIFIED' ? 'Verified · Community' : undefined,
    headline: cap(h.title, 120),
    body: cap(h.summary, 280) || undefined,
    meta,
    source: [
      kindLabel(h),
      authority,
      locality,
      approved ? `Approved ${approved}` : '',
      h.resolved_by_reporter ? 'Resolved by reporter' : '',
    ]
      .filter(Boolean)
      .join(' · '),
    superseded:
      h.status === 'SUPERSEDED' && h.replaced_by ? { by: cap(h.replaced_by.title, 120), at: approved ?? '' } : undefined,
    cardHref: cardHref(h),
    simulated: h.simulated,
  }
}

/** Lead = the first VERIFIED item (server order: VERIFIED by priority then newest); up to 4 others. */
export function feedFrom(data: HeadlinesResponse): BulletinHeadline[] {
  const items = data.items
  if (items.length === 0) return []
  const lead = items.find((h) => h.status === 'VERIFIED') ?? items[0]
  const rest = items.filter((h) => h !== lead).slice(0, MAX_STORIES)
  return [lead, ...rest].map(toBulletin)
}

/** Ticker: verified items only (an empty ticker renders nothing; it never implies "all clear"). */
export function tickerFrom(data: HeadlinesResponse): TickerItem[] {
  return data.items
    .filter((h) => h.status === 'VERIFIED')
    .sort((a, b) => RANK[a.priority] - RANK[b.priority])
    .map((h) => ({
      id: h.id,
      status: 'VERIFIED' as const,
      text: `${cap(h.title, 120)} · ${cap(h.authority_label, 80)}`,
      href: cardHref(h),
      at: h.approved_at,
    }))
}

/** "Seen" toast text for a headline that changed status. */
export function changeMessage(title: string, status: 'SUPERSEDED' | 'REVOKED', replacedBy: string | null): string {
  const t = cap(title, 120)
  if (status === 'REVOKED') return `"${t}" was revoked by the authority. Do not act on it.`
  return replacedBy ? `"${t}" was replaced by "${cap(replacedBy, 120)}".` : `"${t}" was replaced by a newer instruction.`
}

export { clock as headlineClock, cap as capText }

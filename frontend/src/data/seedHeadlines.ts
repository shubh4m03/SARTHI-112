// Seed headlines from design/home-reference.html, shown until phase 2 serves real /api/headlines.
// HONESTY: none of these are real events. Every item carries a visible "simulated" marker in text
// that is always rendered (the meta / source line or the ticker text). src/test/bulletin.test.tsx
// fails if a seed item loses its marker.
import type { StampStatus } from '@/components/bulletin/Stamp'
import type { TickerItem } from '@/components/bulletin/Ticker'
import type { TicketCheck } from '@/components/bulletin/Ticket'

/** One bulletin headline. Phase 2 maps /api/headlines rows onto this shape. */
export interface BulletinHeadline {
  id: string
  status: StampStatus
  /** Stamp words when they differ from the status (e.g. "Verified · Community"). */
  stampLabel?: string
  headline: string
  /** Lead: standfirst. Story: body copy. */
  body?: string
  /** Lead only: mono meta row (source, validity, area). */
  meta?: readonly string[]
  /** Mono source line. */
  source?: string
  /** Set when a newer order replaced this one. */
  superseded?: { by: string; at: string }
  /** In-app link to the card, when there is one. */
  href?: string
  /** In-app link shown as a separate "Open card" link (live headlines with a linked card). */
  cardHref?: string
  /** True for demo content. Simulated items must show "simulated" in visible text. */
  simulated: boolean
}

export const SIMULATED_MARKER = /simulated/i

export const SEED_LEAD: BulletinHeadline = {
  id: 'seed-lead',
  status: 'VERIFIED',
  headline: 'SIMULATED: Zone A residents: move to Relief Centre B before 18:00',
  body:
    'Relief Centre A is flooded. The authority updated its order at 23:52; earlier forwards naming Centre A are now superseded. This card re-checks itself every time it is opened.',
  meta: ['Demo DDMA · Simulated authority', 'Valid until 18:00', 'Applies: Zone A'],
  simulated: true,
}

export const SEED_STORIES: readonly BulletinHeadline[] = [
  {
    id: 'seed-unconfirmed',
    status: 'UNCONFIRMED',
    headline: 'SIMULATED: "All clear, return home" forward is circulating',
    body: 'No official source matches. It relaxes a safety order, so it gets the strongest warning. Do not forward.',
    source: 'Checked 01:18 · Unknown authority · Example, simulated',
    simulated: true,
  },
  {
    id: 'seed-superseded',
    status: 'SUPERSEDED',
    headline: 'SIMULATED: Move to Relief Centre A',
    superseded: { by: 'Relief Centre B', at: '23:52' },
    source: 'Demo DDMA bulletin #3 → #4 · Simulated authority',
    simulated: true,
  },
  {
    id: 'seed-community',
    status: 'VERIFIED',
    stampLabel: 'Verified · Community',
    headline: 'SIMULATED: Road crash near LPU main gate',
    body: '2 injured reported, 1 confirmed by photo. Moving traffic.',
    source: 'Approved by authority 00:41 · Near LPU · Example, simulated',
    simulated: true,
  },
  {
    id: 'seed-corroborated',
    status: 'CORROBORATED',
    headline: 'SIMULATED: Waterlogging on Phagwara–Jalandhar road',
    body: 'Three independent reports, consistent location. Avoid the underpass.',
    source: '3 reports · last 00:58 · Example, simulated',
    simulated: true,
  },
]

export const SEED_TICKER: readonly TickerItem[] = [
  { id: 'seed-t1', status: 'VERIFIED', text: 'SIMULATED: Zone A: move to Relief Centre B · Demo DDMA (simulated)' },
  { id: 'seed-t2', status: 'SUPERSEDED', text: 'SIMULATED: Relief Centre A no longer in use · Demo DDMA (simulated)' },
  { id: 'seed-t3', status: 'UNCONFIRMED', text: 'SIMULATED: "All clear, return home" forward: do not act on it · Example (simulated)' },
  { id: 'seed-t4', status: 'VERIFIED', text: 'SIMULATED: Road crash near LPU main gate · 2 injured (1 confirmed) · Example (simulated)' },
]

/** The reference's example action card (Home, Act-now column). */
export const SEED_TICKET = {
  id: 'SK-7Q2M-K9TD',
  status: 'VERIFIED' as StampStatus,
  title: 'SIMULATED: Move to Relief Centre B',
  kicker: 'ACTION CARD · EXAMPLE, SIMULATED',
  checks: [
    { key: 'AUTHORITY', text: 'Matches Demo DDMA bulletin #4 (simulated)' },
    { key: 'TIME', text: 'Active, issued 23:52' },
    { key: 'PLACE', text: 'You are inside Zone A' },
    { key: 'LATEST', text: 'No newer update or cancel' },
  ] satisfies readonly TicketCheck[],
  /** Validity relative to now: 16:39:12 left, 62% of the window, as drawn in the reference. */
  remainingMs: (16 * 3600 + 39 * 60 + 12) * 1000,
  windowMs: Math.round(((16 * 3600 + 39 * 60 + 12) * 1000) / 0.62),
} as const

/** Concrete issued / expires times for SEED_TICKET, anchored to `now`. */
export function seedTicketWindow(now = Date.now()): { issuedAt: Date; expiresAt: Date } {
  const expiresAt = new Date(now + SEED_TICKET.remainingMs)
  return { issuedAt: new Date(expiresAt.getTime() - SEED_TICKET.windowMs), expiresAt }
}

/** All seed items, for the honesty test. */
export const ALL_SEED: readonly { id: string; visibleText: string }[] = [
  ...[SEED_LEAD, ...SEED_STORIES].map((h) => ({ id: h.id, visibleText: [...(h.meta ?? []), h.source ?? ''].join(' ') })),
  ...SEED_TICKER.map((t) => ({ id: t.id, visibleText: t.text })),
  { id: SEED_TICKET.id, visibleText: SEED_TICKET.kicker },
]

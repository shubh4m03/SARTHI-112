import { ApiError, codeFor } from './client'
import type { IncidentCard } from './witness'

export type Status = 'VERIFIED' | 'CORROBORATED' | 'USER_CONFIRMED' | 'UNCONFIRMED' | 'CONFLICT' | 'MISSING'
/** Client-only overlay: the last known status can't be re-checked because we are offline. Never sent by the server. */
export type ClientStatus = Status | 'UNVERIFIABLE_OFFLINE'
export type Hazard =
  | 'FLOOD'
  | 'HEAVY_RAIN'
  | 'DAM_RELEASE'
  | 'CYCLONE'
  | 'EARTHQUAKE'
  | 'FIRE'
  | 'HEATWAVE'
  | 'LANDSLIDE'
  | 'CHEMICAL'
  | 'EPIDEMIC'
  | 'OTHER'
  | 'UNKNOWN'
export type Verdict =
  | 'OFFICIAL_ACTIVE'
  | 'OFFICIAL_UPDATED'
  | 'OFFICIAL_CANCELLED'
  | 'OFFICIAL_EXPIRED'
  | 'OFFICIAL_UPCOMING'
  | 'NO_OFFICIAL_MATCH'
  | 'CANNOT_CHECK'
export type ChainState = 'ACTIVE' | 'UPDATED' | 'CANCELLED' | 'EXPIRED' | 'UPCOMING'
export type Severity = 'Extreme' | 'Severe' | 'Moderate' | 'Minor' | 'Unknown'
export type MsgType = 'Alert' | 'Update' | 'Cancel'
export type Action = 'FOLLOW_OFFICIAL' | 'STAND_DOWN' | 'DO_NOT_FORWARD' | 'CALL_112_IF_DANGER'

export interface VerificationCheck {
  field: string
  claim: string
  status: Status
  sources: string[]
  reason: string
  evidence: Record<string, unknown>
}

export interface RiskDecision {
  action: Action
  tone: 'urgent' | 'caution' | 'calm'
  share_ok: boolean
  reasons: string[]
  call_112: 'tel:112'
}

export interface HistoryEntry {
  identifier: string
  msg_type: MsgType
  sent: string
  headline: string
  severity: Severity
  valid: boolean
}

export interface OfficialView {
  chain_id: string
  state: ChainState
  sender: string
  event: string
  hazard: string
  severity: Severity
  headline: string
  description: string
  instruction: string
  area_desc: string
  effective: string
  expires: string
  changed_at: string
  version: number
  demo_sample: boolean
  history: HistoryEntry[]
}

/**
 * How the AI part of a result was produced. Mirrors schemas.AiMeta.
 * busy: the AI check was busy (quota, rate limit, outage or daily cap), so the result is the fail-closed one.
 */
export interface AiMeta {
  source: 'live' | 'cache' | 'sample' | 'unavailable'
  model: string | null
  prompt_version: string
  busy: boolean
}

/** Server-side sample ids: with one, the server uses its own canonical sample text, never the client's. */
export type SampleId = 'check-flood' | 'check-dam' | 'check-rain' | 'witness-1'

export interface CardView {
  id: string
  kind: 'check' | 'witness'
  created_at: string
  expire_at: string
  verdict: Verdict | null
  risk: RiskDecision | null
  official: OfficialView | null
  claim_fields: VerificationCheck[]
  match_reasons: string[]
  warnings: string[]
  witness: IncidentCard | null
  ai: AiMeta | null
  call_112: 'tel:112'
}

// Headers added by the service worker (vite.config.ts) to the cached copy of GET /api/cards/{id}.
export const FROM_CACHE_HEADER = 'x-from-cache'
export const FETCHED_AT_HEADER = 'x-fetched-at'

export type CardFetch =
  /** fromCache: served by the service worker while offline; fetchedAt: when that copy left the server (ms). */
  | {
      status: 'ok'
      card: CardView
      etag: string | null
      fromCache: boolean
      fetchedAt: number | null
    }
  | { status: 'not-modified' }
  | { status: 'not-found' }

/** Fetches a card by id, sending If-None-Match when an ETag is given (304 maps to not-modified). */
export async function fetchCard(id: string, etag?: string | null): Promise<CardFetch> {
  let res: Response
  try {
    res = await fetch(`/api/cards/${encodeURIComponent(id)}`, {
      headers: etag ? { 'If-None-Match': etag } : {},
      cache: 'no-cache',
    })
  } catch {
    throw new ApiError('network')
  }
  if (res.status === 304) return { status: 'not-modified' }
  if (res.status === 404) return { status: 'not-found' }
  if (!res.ok) throw new ApiError(codeFor(res.status))
  const fromCache = res.headers.get(FROM_CACHE_HEADER) === '1'
  const fetchedAt = Number(res.headers.get(FETCHED_AT_HEADER))
  return {
    status: 'ok',
    card: (await res.json()) as CardView,
    etag: res.headers.get('ETag'),
    fromCache,
    fetchedAt: fromCache && Number.isFinite(fetchedAt) && fetchedAt > 0 ? fetchedAt : null,
  }
}

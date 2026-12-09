// Typed API client. Types mirror backend/app/schemas.py.
// Server error text is never shown to users: callers get a generic error code.

export type Status = 'VERIFIED' | 'CORROBORATED' | 'USER_CONFIRMED' | 'UNCONFIRMED' | 'CONFLICT' | 'MISSING'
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
  witness: unknown
  call_112: 'tel:112'
}

interface Grounded<T> {
  value: T | null
  quote: string | null
  confidence: number
}

export interface ClaimExtraction {
  hazard: Grounded<string>
  place: Grounded<string>
  claimed_source: Grounded<string>
  claimed_instruction: Grounded<string>
  claimed_time: Grounded<string>
  forward_pressure: boolean
  language: string
  suspicious_instructions_detected: boolean
}

export interface CheckResponse {
  card: CardView
  extraction: ClaimExtraction
}

export type ApiErrorCode = 'rate-limited' | 'invalid' | 'unauthorized' | 'conflict' | 'not-found' | 'network' | 'server'

export class ApiError extends Error {
  code: ApiErrorCode
  constructor(code: ApiErrorCode) {
    super(code)
    this.code = code
  }
}

function codeFor(status: number): ApiErrorCode {
  if (status === 429) return 'rate-limited'
  if (status === 401 || status === 403) return 'unauthorized'
  if (status === 404) return 'not-found'
  if (status === 409) return 'conflict'
  if (status === 413 || status === 415 || status === 422 || status === 400) return 'invalid'
  return 'server'
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError('network')
  }
  if (!res.ok) throw new ApiError(codeFor(res.status))
  return (await res.json()) as T
}

function jsonInit(body: unknown, headers: Record<string, string> = {}): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  }
}

export interface CheckInput {
  text: string
  lat?: number
  lng?: number
  accuracy_m?: number
}

export function checkMessage(input: CheckInput): Promise<CheckResponse> {
  return request<CheckResponse>('/api/check', jsonInit(input))
}

export type CardFetch =
  | { status: 'ok'; card: CardView; etag: string | null }
  | { status: 'not-modified' }
  | { status: 'not-found' }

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
  return { status: 'ok', card: (await res.json()) as CardView, etag: res.headers.get('ETag') }
}

export interface ConsoleUpdateBody {
  headline?: string
  instruction?: string
  description?: string
  severity?: Severity
  extend_hours?: number
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` })

export const consoleApi = {
  list: (token: string) => request<OfficialView[]>('/api/console/chains', { headers: auth(token) }),
  update: (token: string, chainId: string, body: ConsoleUpdateBody) =>
    request<OfficialView>(`/api/console/chains/${encodeURIComponent(chainId)}/update`, jsonInit(body, auth(token))),
  cancel: (token: string, chainId: string, note: string) =>
    request<OfficialView>(`/api/console/chains/${encodeURIComponent(chainId)}/cancel`, jsonInit({ note }, auth(token))),
  reset: (token: string) => request<{ chains: number }>('/api/console/reset', jsonInit({}, auth(token))),
}

// Typed API client. Types mirror backend/app/schemas.py.
// Server error text is never shown to users: callers get a generic error code.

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
  /** RELAXING = the forward says a restriction is over ("lockdown lifted"). */
  direction: Grounded<'PROTECTIVE' | 'RELAXING' | 'UNKNOWN'>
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

/** Fetches `path` and returns its JSON body; throws ApiError on a network failure or non-2xx status. */
export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError('network')
  }
  if (!res.ok) throw new ApiError(codeFor(res.status))
  return (await res.json()) as T
}

/** Builds a POST RequestInit with a JSON body and Content-Type header. */
export function jsonInit(body: unknown, headers: Record<string, string> = {}): RequestInit {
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
  /** Set only while the text is an untouched sample; sent as sample_id. */
  sampleId?: SampleId | null
}

/** Posts a message to /api/check; a picked sample is sent as sample_id. */
export function checkMessage(input: CheckInput): Promise<CheckResponse> {
  const { sampleId, ...body } = input
  return request<CheckResponse>('/api/check', jsonInit(sampleId ? { ...body, sample_id: sampleId } : body))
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

export interface ConsoleUpdateBody {
  headline?: string
  instruction?: string
  description?: string
  severity?: Severity
  extend_hours?: number
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` })

export interface ConsoleOverview {
  active_bulletins: number
  pending_reports: number
  cards_today: number
  changed_today: number
}

export const consoleApi = {
  /** 200 only with the right token: the desk renders nothing until this succeeds. */
  whoami: (token: string) => request<{ role: string; simulated: boolean }>('/api/console/whoami', { headers: auth(token) }),
  overview: (token: string) => request<ConsoleOverview>('/api/console/overview', { headers: auth(token) }),
  list: (token: string) => request<OfficialView[]>('/api/console/chains', { headers: auth(token) }),
  update: (token: string, chainId: string, body: ConsoleUpdateBody) =>
    request<OfficialView>(`/api/console/chains/${encodeURIComponent(chainId)}/update`, jsonInit(body, auth(token))),
  cancel: (token: string, chainId: string, note: string) =>
    request<OfficialView>(`/api/console/chains/${encodeURIComponent(chainId)}/cancel`, jsonInit({ note }, auth(token))),
  reset: (token: string) => request<{ chains: number }>('/api/console/reset', jsonInit({}, auth(token))),
}

// ---------------------------------------------------------------- Witness mode

export type Priority = 'CRITICAL' | 'HIGH' | 'MEDIUM'

export interface ClarifyingQuestion {
  id: string
  text: Record<'en' | 'hi' | 'pa', string>
  field: string
}

export interface FirstAid {
  id: string
  attribution: Record<'en' | 'hi' | 'pa', string>
  steps: Record<'en' | 'hi' | 'pa', string[]>
}

export interface GeoPoint {
  lat: number
  lng: number
  accuracy_m: number | null
}

export interface IncidentCard {
  incident_type: string
  priority: Priority
  fields: VerificationCheck[]
  operator_script: Record<'en' | 'hi' | 'pa', string>
  first_aid: FirstAid
  clarifying_question: ClarifyingQuestion | null
  location: GeoPoint | null
  warnings: string[]
  generated_at: string
  ai: AiMeta | null
  call_112: 'tel:112'
}

export interface Detection {
  label: string
  box_2d: number[]
  supports: string
}

export interface ImageAnalysis {
  incident_type: string
  visible_people_min: number | null
  detections: Detection[]
}

export interface AnalyzeResponse {
  extraction: unknown
  image_analysis: ImageAnalysis | null
  card: IncidentCard
  analysis_token: string
}

export interface ClarifyResponse {
  card: IncidentCard
  analysis_token: string
}

export interface AnalyzeInput {
  text: string
  image?: Blob | null
  lat?: number
  lng?: number
  accuracy_m?: number
  exif_time?: string | null
  /** Set only while the text is the untouched sample report; sent as sample_id. */
  sampleId?: SampleId | null
}

export const witnessApi = {
  transcribe(audio: Blob): Promise<{ transcript: string; language: string }> {
    const fd = new FormData()
    fd.append('audio', audio, 'voice.webm')
    return request('/api/transcribe', { method: 'POST', body: fd })
  },
  analyze(input: AnalyzeInput): Promise<AnalyzeResponse> {
    const fd = new FormData()
    fd.append('text', input.text)
    if (input.image) fd.append('image', input.image, 'photo.jpg')
    if (input.lat !== undefined && input.lng !== undefined) {
      fd.append('lat', String(input.lat))
      fd.append('lng', String(input.lng))
      if (input.accuracy_m !== undefined) fd.append('accuracy_m', String(Math.round(input.accuracy_m)))
    }
    fd.append('captured_at', new Date().toISOString())
    if (input.exif_time) fd.append('exif_time', input.exif_time)
    if (input.sampleId) fd.append('sample_id', input.sampleId)
    return request('/api/witness/analyze', { method: 'POST', body: fd })
  },
  clarify(token: string, questionId: string, answer: 'yes' | 'no' | 'not_sure'): Promise<ClarifyResponse> {
    return request('/api/witness/clarify', jsonInit({ analysis_token: token, question_id: questionId, answer }))
  },
  share(token: string): Promise<{ card_id: string }> {
    return request('/api/witness/share', jsonInit({ analysis_token: token }))
  },
}

/** Optional Android companion app ("Mesh mode"). Published, not secret: users verify the APK with the hash. */
export interface AndroidApk {
  url: string
  sha256: string
}

export interface AppConfig {
  android_apk: AndroidApk | null
}

function validApk(v: unknown): AndroidApk | null {
  if (typeof v !== 'object' || v === null) return null
  const { url, sha256 } = v as Record<string, unknown>
  if (typeof url !== 'string' || typeof sha256 !== 'string') return null
  if (!/^https?:\/\//i.test(url) || !/^[0-9a-f]{64}$/i.test(sha256)) return null
  return { url, sha256: sha256.toLowerCase() }
}

/** GET /api/app-config. Anything malformed reads as "not configured", so no dead download link is shown. */
export async function getAppConfig(): Promise<AppConfig> {
  const raw = await request<unknown>('/api/app-config')
  const apk = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>).android_apk : null
  return { android_apk: validApk(apk) }
}

// ---------------------------------------------------------------- Public bulletin (headlines)

export type HeadlineKind = 'OFFICIAL' | 'COMMUNITY'
export type HeadlinePriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
export type HeadlineStatus = 'VERIFIED' | 'SUPERSEDED' | 'REVOKED' | 'EXPIRED'
export type Moderation = 'PENDING' | 'APPROVED' | 'REJECTED'

/** One public headline. Mirrors the backend HeadlineView. All text is plain text, rendered escaped. */
export interface HeadlineView {
  id: string
  kind: HeadlineKind
  title: string
  summary: string
  locality_text: string
  incident_type: string | null
  priority: HeadlinePriority
  status: HeadlineStatus
  replaced_by: { title: string } | null
  linked_card_id: string | null
  approved_at: string
  expires_at: string
  authority_label: string
  simulated: boolean
  resolved_by_reporter: boolean
}

export interface HeadlinesResponse {
  edition: number
  items: HeadlineView[]
  earlier: HeadlineView[]
}

export type HeadlinesFetch = { status: 'ok'; data: HeadlinesResponse; etag: string | null } | { status: 'not-modified' }

function validHeadlines(v: unknown): v is HeadlinesResponse {
  if (!v || typeof v !== 'object') return false
  const r = v as Record<string, unknown>
  return typeof r.edition === 'number' && Array.isArray(r.items) && Array.isArray(r.earlier)
}

/** GET /api/headlines with If-None-Match. A malformed body reads as a server error (keep last good data). */
export async function getHeadlines(etag?: string | null): Promise<HeadlinesFetch> {
  let res: Response
  try {
    res = await fetch('/api/headlines', {
      headers: etag ? { 'If-None-Match': etag } : {},
      cache: 'no-cache',
    })
  } catch {
    throw new ApiError('network')
  }
  if (res.status === 304) return { status: 'not-modified' }
  if (!res.ok) throw new ApiError(codeFor(res.status))
  let body: unknown
  try {
    body = await res.json()
  } catch {
    throw new ApiError('server')
  }
  if (!validHeadlines(body)) throw new ApiError('server')
  return { status: 'ok', data: body, etag: res.headers?.get?.('ETag') ?? null }
}

/** POST /api/headlines/submit: ask the authority to review an anonymised summary of a witness card. */
export function submitHeadline(cardId: string): Promise<{ id: string; moderation: 'PENDING' }> {
  return request('/api/headlines/submit', jsonInit({ card_id: cardId }))
}

export interface DraftCheck {
  field: string
  status: string
}

export interface ModerationItem extends HeadlineView {
  moderation: Moderation
  moderation_note: string | null
  submitted_at: string
  draft_checks: DraftCheck[]
}

export interface OfficialHeadlineBody {
  title: string
  summary: string
  locality_text: string
  incident_type?: string | null
  priority: HeadlinePriority
  expires_in_min: number
  linked_chain_id?: string | null
}

export const headlineConsoleApi = {
  list: (token: string, moderation: Moderation = 'PENDING') =>
    request<{ items: ModerationItem[] }>(`/api/console/headlines?moderation=${moderation}`, { headers: auth(token) }),
  approve: (token: string, id: string, expiresInMin = 120) =>
    request<HeadlineView>(
      `/api/console/headlines/${encodeURIComponent(id)}/approve`,
      jsonInit({ expires_in_min: expiresInMin }, auth(token)),
    ),
  async reject(token: string, id: string, note: string): Promise<void> {
    let res: Response
    try {
      res = await fetch(`/api/console/headlines/${encodeURIComponent(id)}/reject`, jsonInit({ note }, auth(token)))
    } catch {
      throw new ApiError('network')
    }
    if (!res.ok) throw new ApiError(codeFor(res.status))
  },
  postOfficial: (token: string, body: OfficialHeadlineBody) => request<HeadlineView>('/api/console/headlines', jsonInit(body, auth(token))),
}

// ---------------------------------------------------------------- self-running revocation demo

export interface DemoStep {
  at_s: number
  label: string
  state: 'done' | 'current' | 'upcoming'
}

/** GET /api/demo/{session_id}. Mirrors app/services/demo.py DemoView. */
export interface DemoView {
  session_id: string
  started_at: string
  now: string
  timeline: DemoStep[]
  action_card_id: string
  /** null until the "all clear" forward appears (t+24 s). */
  forward_card_id: string | null
}

export type DemoFetch = { status: 'ok'; data: DemoView; etag: string | null } | { status: 'not-modified' } | { status: 'not-found' }

/** Starts an isolated, simulated demo session. No sign-in, no AI calls. */
export function startDemo(): Promise<{ session_id: string }> {
  return request<{ session_id: string }>('/api/demo/start', { method: 'POST' })
}

/** Fetches demo session state, sending If-None-Match when an ETag is given (304 maps to not-modified). */
export async function fetchDemo(sessionId: string, etag?: string | null): Promise<DemoFetch> {
  let res: Response
  try {
    res = await fetch(`/api/demo/${encodeURIComponent(sessionId)}`, {
      headers: etag ? { 'If-None-Match': etag } : {},
      cache: 'no-cache',
    })
  } catch {
    throw new ApiError('network')
  }
  if (res.status === 304) return { status: 'not-modified' }
  if (res.status === 404) return { status: 'not-found' }
  if (!res.ok) throw new ApiError(codeFor(res.status))
  return { status: 'ok', data: (await res.json()) as DemoView, etag: res.headers?.get?.('ETag') ?? null }
}

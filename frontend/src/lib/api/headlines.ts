import { ApiError, auth, codeFor, jsonInit, request } from './client'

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

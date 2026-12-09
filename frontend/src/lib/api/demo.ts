import { ApiError, codeFor, request } from './client'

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

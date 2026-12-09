// Typed API client. Types mirror backend/app/schemas.py.
// Server error text is never shown to users: callers get a generic error code.

export type ApiErrorCode = 'rate-limited' | 'invalid' | 'unauthorized' | 'conflict' | 'not-found' | 'network' | 'server'

export class ApiError extends Error {
  code: ApiErrorCode
  constructor(code: ApiErrorCode) {
    super(code)
    this.code = code
  }
}

export function codeFor(status: number): ApiErrorCode {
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

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` })

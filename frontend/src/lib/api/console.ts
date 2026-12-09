import { auth, jsonInit, request } from './client'
import type { OfficialView, Severity } from './cards'

export interface ConsoleUpdateBody {
  headline?: string
  instruction?: string
  description?: string
  severity?: Severity
  extend_hours?: number
}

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

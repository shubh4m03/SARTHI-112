import { ApiError } from '@/lib/api'

export function errorText(err: unknown): string {
  const code = err instanceof ApiError ? err.code : 'server'
  if (code === 'unauthorized') return 'Token not accepted.'
  if (code === 'conflict') return 'This alert is already cancelled.'
  if (code === 'not-found') return 'Alert not found.'
  if (code === 'invalid') return 'Check the form values.'
  return 'Request failed. Try again.'
}

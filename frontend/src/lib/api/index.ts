// Typed API client. Types mirror backend/app/schemas.py.
// Server error text is never shown to users: callers get a generic error code.
// Public entry point: '@/lib/api' resolves here. codeFor and auth stay internal to the api modules.

export { ApiError, jsonInit, request } from './client'
export type { ApiErrorCode } from './client'
export * from './cards'
export * from './check'
export * from './console'
export * from './witness'
export * from './config'
export * from './headlines'
export * from './demo'

import { useSyncExternalStore } from 'react'

export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function query(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(REDUCED_MOTION_QUERY)
    : null
}

/** True when the user asked the OS for less motion. Without matchMedia, motion stays on. */
export function prefersReducedMotion(): boolean {
  return query()?.matches === true
}

function subscribe(onChange: () => void): () => void {
  const mq = query()
  if (!mq) return () => {}
  mq.addEventListener?.('change', onChange)
  return () => mq.removeEventListener?.('change', onChange)
}

/**
 * Live reduced-motion preference. Components render a static, fully drawn state when true:
 * no keyframes run, nothing waits on an animation to show its final content.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false)
}

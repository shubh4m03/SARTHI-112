import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '@/lib/motion'

export type CountUpProps = {
  /** Final value. */
  to: number
  /** Start value on first render (later changes count from the previous value). */
  from?: number
  /** Seconds, capped at 2.4 (every sequence stays under 2.5 s). */
  duration?: number
  /** Formats the displayed integer, e.g. (n) => n.toString().padStart(4, '0'). */
  format?: (n: number) => string
  className?: string
}

/**
 * CountUp (React Bits equivalent, hand-built: the registry version pulls an in-view observer and
 * spring physics we do not need). Changes text only; under reduced motion shows the final value at once.
 */
export function CountUp({ to, from = 0, duration = 1, format = String, className }: CountUpProps) {
  const reduced = useReducedMotion()
  const [value, setValue] = useState(reduced ? to : from)
  const shown = useRef(reduced ? to : from) // the value on screen, so a change counts on from there

  useEffect(() => {
    const start = shown.current
    if (reduced || start === to || typeof requestAnimationFrame !== 'function') {
      shown.current = to
      setValue(to)
      return
    }
    const ms = Math.min(duration, 2.4) * 1000
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms)
      const eased = 1 - (1 - k) ** 3
      shown.current = Math.round(start + (to - start) * eased)
      setValue(shown.current)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [to, duration, reduced])

  return (
    <span className={className} data-value={to}>
      {format(value)}
    </span>
  )
}

import { useEffect, useState, type CSSProperties } from 'react'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'

/**
 * Check mark that draws itself (stroke-dashoffset 1 → 0 on a pathLength of 1).
 * Hand-built in the spirit of React Bits "Status Mark"; static and fully drawn under reduced motion.
 */
export function CheckMark({ delayMs = 0, className }: { delayMs?: number; className?: string }) {
  const reduced = useReducedMotion()
  const draw = reduced ? undefined : 'draw-stroke'
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      data-motion={reduced ? 'static' : 'animated'}
      className={cn('size-6 shrink-0 text-st-verified', className)}
      style={{ '--d': `${delayMs}ms` } as CSSProperties}
    >
      <rect x="2.5" y="2.5" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.5" pathLength={1} className={draw} />
      <path
        d="M7 12.5l3.2 3.2L17 9"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="square"
        strokeLinejoin="miter"
        pathLength={1}
        className={cn(draw, draw && 'draw-later')}
      />
    </svg>
  )
}

function Pending() {
  const reduced = useReducedMotion()
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="size-6 shrink-0 text-ink">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
      <circle
        cx="12"
        cy="12"
        r="10"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="butt"
        pathLength={1}
        strokeDasharray="0.3 0.7"
        className={reduced ? undefined : 'step-spin'}
      />
    </svg>
  )
}

function Waiting() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="size-6 shrink-0 text-st-neutral">
      <rect x="2.5" y="2.5" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
    </svg>
  )
}

/**
 * Verification sequence as a ruled, numbered list: each step goes waiting → checking → done, and its
 * check mark draws in.
 * The ordered list stays a polite live region and every step carries its state as text.
 */
export function StepList({
  labels,
  stateText,
  active,
  testId,
}: {
  labels: string[]
  stateText: { done: string; now: string; wait: string }
  active: number
  testId: string
}) {
  return (
    <ol aria-live="polite" className="grid border-t border-ink" data-testid={testId}>
      {labels.map((label, i) => {
        const state = i < active ? 'done' : i === active ? 'now' : 'wait'
        return (
          <li
            key={label}
            data-state={state}
            className={cn(
              'grid grid-cols-[2.5rem_auto_1fr] items-center gap-3 border-b border-rule py-3 text-lg',
              state === 'wait' && 'text-ink-soft',
              state === 'now' && 'font-semibold',
            )}
          >
            <span aria-hidden="true" className="font-mono text-sm text-ink-soft">
              {String(i + 1).padStart(2, '0')}
            </span>
            {state === 'done' ? <CheckMark /> : state === 'now' ? <Pending /> : <Waiting />}
            <span>{label}</span>
            <span className="sr-only">({stateText[state]})</span>
          </li>
        )
      })}
    </ol>
  )
}

/** Counts from 0 to `to` with an ease-out curve (React Bits "Count Up" equivalent). Shows `to` at once under reduced motion. */
export function CountUp({ to, durationMs = 900, delayMs = 0, className }: { to: number; durationMs?: number; delayMs?: number; className?: string }) {
  const reduced = useReducedMotion()
  const [n, setN] = useState(0)
  useEffect(() => {
    if (reduced) return
    let raf = 0
    const start = performance.now() + delayMs
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / durationMs))
      setN(Math.round(to * (1 - (1 - p) ** 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, durationMs, delayMs, reduced])
  return <span className={cn('tabular-nums', className)}>{reduced ? to : n}</span>
}

/** Decorative level bars beside the recording timer. Not driven by audio: it only says "listening". */
export function VoiceBars() {
  const reduced = useReducedMotion()
  return (
    <span aria-hidden="true" data-testid="voice-bars" className="inline-flex h-6 items-end gap-1">
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={cn('block w-1.5 bg-ink', reduced ? 'h-3' : 'voice-bar h-6')}
          style={{ animationDelay: `${i * 110}ms` }}
        />
      ))}
    </span>
  )
}

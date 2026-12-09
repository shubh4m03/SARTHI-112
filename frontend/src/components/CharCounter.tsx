import { useState } from 'react'

/** Remaining-character thresholds that are announced once each, as the user crosses them. */
const THRESHOLDS = [0, 50, 200]

const bucketOf = (left: number) => THRESHOLDS.find((n) => left <= n) ?? null

/**
 * Visible "N characters left" counter. Screen readers get it through the input's aria-describedby,
 * plus one polite announcement per threshold crossed (200, 50, 0), never one per keystroke.
 */
export function CharCounter({ id, used, max, label }: { id: string; used: number; max: number; label: string }) {
  const left = Math.max(0, max - used)
  const bucket = bucketOf(left)
  const [prev, setPrev] = useState(bucket)
  const [said, setSaid] = useState('')
  if (bucket !== prev) {
    setPrev(bucket)
    setSaid(bucket === null ? '' : `${left} ${label}`)
  }
  return (
    <>
      <p id={id} data-testid="char-counter" className="font-mono text-xs uppercase tracking-[0.04em] text-muted tabular-nums">
        {left} {label}
      </p>
      <output aria-live="polite" className="sr-only">
        {said}
      </output>
    </>
  )
}

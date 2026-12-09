import { useEffect, useState } from 'react'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'

export type DecryptedTextProps = {
  text: string
  /** Total reveal time in ms, capped at 2400. */
  duration?: number
  /** Scramble alphabet. Defaults to the characters a ticket ID uses. */
  characters?: string
  className?: string
}

const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789'

/**
 * DecryptedText (React Bits equivalent, hand-built: the registry version is ~20 kB of hover and
 * canvas-measurement code). Reveals once, left to right, on first mount. Screen readers get the final
 * text only; under reduced motion the final text shows at once. Mono fonts keep the width fixed.
 */
export function DecryptedText({ text, duration = 900, characters = ID_CHARS, className }: DecryptedTextProps) {
  const reduced = useReducedMotion()
  const [revealed, setRevealed] = useState(reduced ? text.length : 0)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (reduced || typeof requestAnimationFrame !== 'function') {
      setRevealed(text.length)
      return
    }
    setRevealed(0)
    const ms = Math.min(duration, 2400)
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms)
      setRevealed(Math.round(k * text.length))
      setTick((n) => n + 1)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [text, duration, reduced])

  if (revealed >= text.length) return <span className={cn('font-mono', className)}>{text}</span>

  const shown = Array.from(text, (ch, i) =>
    i < revealed || /[\s\-·:]/.test(ch) ? ch : characters[(i * 7 + tick * 13) % characters.length],
  ).join('')

  return (
    <span className={cn('font-mono', className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" data-testid="decrypted-visual">
        {shown}
      </span>
    </span>
  )
}

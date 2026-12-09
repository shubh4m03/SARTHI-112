import { useEffect } from 'react'
import { istParts } from './time'

export type ToastProps = {
  /** Time of the change, shown as "STATUS CHANGED · HH:MM" (IST). */
  at: Date
  /** Plain text message (serif). */
  message: string
  onClose: () => void
  /** Auto-hide after this many ms. Default 8 s. */
  hideAfterMs?: number
}

/**
 * The reference .toast: fixed bottom-right, 2px ink border, 8px red left stripe, hard 6px ink shadow,
 * a mono "STATUS CHANGED · HH:MM" kicker and a serif message. role=status (polite). It appears at once
 * (no slide-in), so it is equally still under reduced motion. Auto-hides; a close button dismisses it.
 */
export function Toast({ at, message, onClose, hideAfterMs = 8000 }: ToastProps) {
  useEffect(() => {
    const t = window.setTimeout(onClose, hideAfterMs)
    return () => window.clearTimeout(t)
  }, [onClose, hideAfterMs, message])
  return (
    <output
      data-testid="status-toast"
      className="fixed bottom-24 right-5 z-40 max-w-[360px] rounded-[2px] border-2 border-l-8 border-ink border-l-st-revoked bg-surface py-3.5 pl-4 pr-10 shadow-[6px_6px_0_var(--color-ink)] desk:bottom-5"
    >
      <b className="block font-mono text-[11px] tracking-[0.12em] text-st-revoked">STATUS CHANGED · {istParts(at).time}</b>
      <span lang="en" className="mt-1 block font-serif text-xl leading-[1.15] text-ink">
        {message}
      </span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss status change"
        className="absolute right-1.5 top-1.5 inline-flex size-8 items-center justify-center font-mono text-lg text-ink"
      >
        ×
      </button>
    </output>
  )
}

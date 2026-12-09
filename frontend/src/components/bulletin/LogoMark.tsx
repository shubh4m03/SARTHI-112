import { cn } from '@/lib/utils'

/**
 * SARTHI-112 mark: a shield that is also a location pin, with a live signal and a verification
 * check (safety, place, live, verified). Colours come from tokens, so it follows light and dark.
 * Decorative: the wordmark beside it carries the name.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 160" aria-hidden="true" focusable="false" className={cn('inline-block h-[1em] w-auto', className)}>
      <path d="M70 18 L122 36 V78 C122 112 98 136 70 152 C42 136 18 112 18 78 V36 Z" className="fill-ink" />
      <rect x="40" y="56" width="60" height="52" rx="5" className="fill-paper" />
      <rect x="40" y="56" width="8" height="52" rx="2" className="fill-st-verified" />
      <path d="M58 82 l9 9 l19 -21" fill="none" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" className="stroke-st-verified" />
      <path d="M54 12 A22 22 0 0 1 86 12" fill="none" strokeWidth="6" strokeLinecap="round" className="stroke-sos" />
      <path d="M44 4 A36 36 0 0 1 96 4" fill="none" strokeWidth="6" strokeLinecap="round" opacity=".45" className="stroke-sos" />
      <circle cx="70" cy="128" r="7" className="fill-sos" />
    </svg>
  )
}

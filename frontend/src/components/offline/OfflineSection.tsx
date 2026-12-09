import type { ReactNode, Ref } from 'react'
import { cn } from '@/lib/utils'

/**
 * A numbered Live Bulletin section: the two-digit mono number in ink beside a serif heading.
 * `ruled` (default): a 2px ink rule on top, content in ruled lists below. `panel`: the reference
 * ink-bordered panel (2px ink, surface, 2px corners). `numbers`: the panel with the 3px double top
 * rule of the reference numbers table.
 * The number is decorative (aria-hidden), so the region's accessible name stays the heading text.
 */
export function OfflineSection({
  n,
  id,
  title,
  headingRef,
  variant = 'ruled',
  className,
  children,
}: {
  n: number
  id: string
  title: ReactNode
  headingRef?: Ref<HTMLHeadingElement>
  variant?: 'ruled' | 'panel' | 'numbers'
  className?: string
  children: ReactNode
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'grid min-w-0 content-start gap-4',
        variant === 'ruled' && 'border-t-2 border-ink pt-3',
        variant === 'panel' && 'rounded-[2px] border-2 border-ink bg-surface p-[18px] desk:p-6',
        variant === 'numbers' && 'rounded-[2px] border-2 border-t-[3px] border-ink bg-surface px-4 pb-3.5 pt-3 [border-top-style:double]',
        className,
      )}
    >
      <h2
        id={id}
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        className={cn(
          'flex items-baseline gap-3 font-normal outline-none',
          variant === 'numbers' ? 'label-caps text-muted' : 'font-serif text-story',
        )}
      >
        <span aria-hidden="true" className="label-caps shrink-0 text-ink">
          {String(n).padStart(2, '0')}
        </span>
        <span>{title}</span>
      </h2>
      {children}
    </section>
  )
}

import { LazyMotion, m } from 'motion/react'
import type { ReactNode } from 'react'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'

// The animation features load in their own chunk, after first paint: the list renders without them.
const loadFeatures = () => import('./motion-features').then((r) => r.default)

export type AnimatedListProps<T> = {
  items: readonly T[]
  getKey: (item: T) => string
  renderItem: (item: T, index: number) => ReactNode
  /** Ordered by default: a bulletin feed has an order. */
  as?: 'ol' | 'ul'
  className?: string
  itemClassName?: string
  /** Accessible name for the list. */
  label?: string
}

/**
 * AnimatedList (React Bits equivalent, hand-built on `motion`: the registry version pulls in an icon
 * library and scroll-fade overlays). New items rise in once (opacity + transform, 300 ms, staggered
 * up to 1.2 s). Under reduced motion every item is in its final place at once.
 * Do not use it for alerts, conflicts or operator text: those must appear without motion.
 */
export function AnimatedList<T>({
  items,
  getKey,
  renderItem,
  as = 'ol',
  className,
  itemClassName,
  label,
}: AnimatedListProps<T>) {
  const reduced = useReducedMotion()
  const List = as
  return (
    <LazyMotion features={loadFeatures} strict>
      <List className={cn('grid', className)} aria-label={label}>
        {items.map((item, i) => (
          <m.li
            key={getKey(item)}
            className={itemClassName}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduced ? { duration: 0 } : { duration: 0.3, ease: 'easeOut', delay: Math.min(i * 0.06, 0.9) }}
          >
            {renderItem(item, i)}
          </m.li>
        ))}
      </List>
    </LazyMotion>
  )
}

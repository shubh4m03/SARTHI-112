import { cn } from '@/lib/utils'

export type StepListProps = {
  /** Step names in order: ["What's happening", "Photo", "Location", "Review"]. */
  steps: readonly string[]
  /** 0-based index of the current step. */
  current: number
  /** Accessible name of the list, e.g. "Report steps". */
  label: string
  className?: string
}

/**
 * Dispatch-form progress as a ruled step list ("01 What's happening · 02 Photo · ..."), not a bar.
 * The current step carries aria-current="step" and a heavy rule; done steps are struck through by a rule, not colour.
 */
export function StepList({ steps, current, label, className }: StepListProps) {
  return (
    <ol aria-label={label} data-testid="step-list" className={cn('grid grid-flow-col auto-cols-fr border-t border-ink', className)}>
      {steps.map((name, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo'
        return (
          <li
            key={name}
            aria-current={state === 'current' ? 'step' : undefined}
            data-state={state}
            className={cn(
              'grid gap-0.5 border-t-4 pt-2 pr-2 text-sm',
              state === 'current' ? 'border-ink font-semibold text-ink' : 'border-transparent text-ink-soft',
            )}
          >
            <span className="font-mono text-xs">{String(i + 1).padStart(2, '0')}</span>
            <span className={cn('leading-tight', state === 'done' && 'line-through decoration-1')}>{name}</span>
          </li>
        )
      })}
    </ol>
  )
}

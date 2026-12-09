import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

// Dispatch-form fields: large, square, 1px field border (>= 3:1), surface fill.
const FIELD =
  'w-full rounded-[2px] border border-field bg-surface px-3 text-lg text-ink placeholder:text-ink-soft aria-[invalid=true]:border-st-revoked'

/** Dispatch-form text input. */
export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return <input type={type} className={cn(FIELD, 'min-h-14', className)} {...props} />
}

/** Dispatch-form multi-line text field (5 rows by default). */
export function Textarea({ className, rows = 5, ...props }: ComponentProps<'textarea'>) {
  return <textarea rows={rows} className={cn(FIELD, 'min-h-32 py-3 leading-relaxed', className)} {...props} />
}

/** Field label: small caps, letter-spaced. Pass htmlFor. */
export function Label({ className, ...props }: ComponentProps<'label'>) {
  // Callers pass htmlFor (or wrap the control) through props.
  // oxlint-disable-next-line jsx-a11y/label-has-associated-control
  return <label className={cn('label-caps block text-ink', className)} {...props} />
}

import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

// Live Bulletin buttons: square (2px) corners, 1px rules, flat fills, no transitions.
export const buttonVariants = cva(
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-[2px] px-5 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-60',
  {
    variants: {
      variant: {
        primary: 'border border-ink bg-ink text-paper hover:bg-ink-soft',
        outline: 'border border-ink bg-transparent text-ink hover:bg-paper-deep',
        ghost: 'text-ink underline-offset-4 hover:bg-paper-deep hover:underline',
        danger: 'bg-sos text-white',
      },
      size: { sm: 'min-h-10 px-3 text-sm', md: '', lg: 'min-h-14 px-6 text-lg' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

export type ButtonProps = ComponentProps<'button'> & VariantProps<typeof buttonVariants>

/** Styled button (type="button" by default) with variant and size options. */
export function Button({ className, variant, size, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
}

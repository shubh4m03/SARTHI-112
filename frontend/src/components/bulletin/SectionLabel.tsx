import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type SectionLabelProps = {
  /** Section number, shown as two digits in ink: 1 -> "01". Omit for an unnumbered label. */
  n?: number | string
  children: ReactNode
  /** Heading level or plain text. Default h2. */
  as?: 'h2' | 'h3' | 'h4' | 'p' | 'span'
  id?: string
  /** 1px ink rule above the label (ruled lists on inner pages). Default false, as in the reference. */
  rule?: boolean
  className?: string
}

/** The reference section label, "01 LEAD · OFFICIAL": mono 11px, 0.16em tracking, muted, number in ink. */
export function SectionLabel({ n, children, as: Tag = 'h2', id, rule = false, className }: SectionLabelProps) {
  const num = typeof n === 'number' ? String(n).padStart(2, '0') : n
  return (
    <Tag
      id={id}
      className={cn('label-caps mb-3.5 flex items-baseline gap-2.5 text-muted', rule && 'border-t border-ink pt-2', className)}
    >
      {num != null && <span className="text-ink">{num}</span>}
      <span>{children}</span>
    </Tag>
  )
}

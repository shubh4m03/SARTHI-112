import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { Icon, type IconName } from './icons'

export type ActLinkProps = {
  /** In-app path. */
  to: string
  title: ReactNode
  /** Mono note on the right of the title: "→" (default) or e.g. "30s". Decorative. */
  aside?: ReactNode
  description?: ReactNode
  icon?: IconName
  /** Inverted ink panel: the first, most important action. */
  primary?: boolean
  className?: string
}

/**
 * The reference Act-now link: 2px ink panel on a hard 4px offset in the rule colour; on hover it lifts
 * 2px up-left onto an ink offset (the only interactive shadow). Serif 1.6rem title, 14px muted line.
 * Stack them directly: each carries the reference 14px bottom margin.
 */
export function ActLink({ to, title, aside = '→', description, icon, primary = false, className }: ActLinkProps) {
  return (
    <Link
      to={to}
      data-testid="act-link"
      className={cn(
        'act-link mb-3.5 block rounded-[2px] border-2 border-ink px-[18px] pb-[18px] pt-5 no-underline',
        primary ? 'bg-ink text-paper' : 'bg-surface text-ink',
        className,
      )}
    >
      {icon && (
        <span aria-hidden="true" className="mb-2.5 inline-flex size-[34px] items-center justify-center rounded-[2px] border-[1.5px] border-current">
          <Icon name={icon} className="size-[18px]" />
        </span>
      )}
      <span className="flex items-baseline justify-between gap-3 font-serif text-act">
        <span>{title}</span>
        <span aria-hidden="true" className={cn('font-mono text-xs', primary ? 'text-inv-muted' : 'text-muted')}>
          {aside}
        </span>
      </span>
      {description != null && (
        <span className={cn('mt-1.5 block text-sm', primary ? 'text-inv-muted' : 'text-muted')}>{description}</span>
      )}
    </Link>
  )
}

import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Icon } from './icons'

export type Call112Props = {
  className?: string
  testId?: string
  /** util: the reference util-bar button (14px). block (default): 56px tall, 18px, for bars and panels. */
  size?: 'util' | 'block'
}

/**
 * The Call 112 action: a plain tel:112 link, solid #B42318 with white text in both themes.
 * Never disabled, never animated (no transition, no motion classes), never hidden behind JS.
 */
export function Call112({ className = '', testId = 'call-112', size = 'block' }: Call112Props) {
  const { t } = useI18n()
  return (
    <a
      href="tel:112"
      aria-label={t('call112Label')}
      data-testid={testId}
      className={cn(
        'inline-flex items-center justify-center rounded-[2px] bg-sos font-sans font-semibold normal-case tracking-normal text-white no-underline',
        size === 'util' ? 'gap-2 px-3.5 py-2 text-sm' : 'min-h-14 gap-2 px-5 text-lg',
        className,
      )}
    >
      <Icon name="phone" strokeWidth={2.4} className={size === 'util' ? 'size-3.5' : 'size-5'} />
      {t('call112')}
    </a>
  )
}

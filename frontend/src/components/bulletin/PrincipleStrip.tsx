import { useI18n, type StringKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const ITEMS: readonly [StringKey, StringKey][] = [
  ['principle1k', 'principle1v'],
  ['principle2k', 'principle2v'],
  ['principle3k', 'principle3v'],
  ['principle4k', 'principle4v'],
]

/**
 * The reference principle strip: an ink band, four columns (two under 900px) with roman numerals in
 * mono and the principle in serif. "I · GEMINI understands the chaos ... IV · HUMANS act. Status stays live."
 */
export function PrincipleStrip({ className }: { className?: string }) {
  const { t } = useI18n()
  return (
    <section
      aria-label={t('principleLabel')}
      data-testid="principle-strip"
      className={cn('grid grid-cols-2 border-y border-ink bg-ink text-paper desk:grid-cols-4', className)}
    >
      {ITEMS.map(([k, v], i) => (
        <div
          key={k}
          className={cn(
            'border-inv-rule px-[18px] pb-5 pt-[18px]',
            i < 3 && 'desk:border-r',
            i % 2 === 0 && 'max-desk:border-r',
            i < 2 && 'max-desk:border-b',
          )}
        >
          <p className="font-mono text-[0.6875rem] uppercase tracking-[0.14em] text-inv-faint">{t(k)}</p>
          <p className="mt-1 font-serif text-card">{t(v)}</p>
        </div>
      ))}
    </section>
  )
}

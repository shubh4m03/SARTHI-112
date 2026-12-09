import { useId } from 'react'
import numbers from '@/data/offline_numbers.json'
import { useI18n, type Lang } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { SectionLabel } from './SectionLabel'

export type NumberEntry = { number: string; label: Record<Lang, string> }

export type NumbersTableProps = {
  /** Section number in the label. Default 3 ("03 Emergency numbers"). */
  n?: number
  /** Rows. Default: every number in src/data/offline_numbers.json (the same list the offline pages ship). */
  entries?: readonly NumberEntry[]
  /** Heading level of the label. Default h2. */
  as?: 'h2' | 'h3'
  className?: string
}

/**
 * The reference numbers panel: surface, 2px ink border with a 3px double top rule, a numbered label,
 * ruled rows (name as a tel: link, number right-aligned in mono) and the "Verify locally" line.
 */
export function NumbersTable({ n = 3, entries = numbers, as = 'h2', className }: NumbersTableProps) {
  const { t, lang } = useI18n()
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      data-testid="numbers-table"
      className={cn('mt-1.5 rounded-[2px] border-2 border-t-[3px] border-ink [border-top-style:double] bg-surface px-4 pb-3.5 pt-3', className)}
    >
      <SectionLabel n={n} as={as} id={id}>
        {t('numbersTitle')}
      </SectionLabel>
      <table className="w-full border-collapse text-sm">
        <tbody>
          {entries.map((e) => {
            const digits = e.number.replace(/\D/g, '')
            return (
              <tr key={e.number}>
                <td className="border-b border-rule py-[7px]">
                  <a href={`tel:${digits}`} className="no-underline hover:underline">
                    {e.label[lang]}
                  </a>
                </td>
                <td className="border-b border-rule py-[7px] text-right font-mono font-medium">{e.number}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted">{t('numbersFine')}</p>
    </section>
  )
}

import { StatusBadge } from '@/components/Status'
import { statusStripe } from '@/components/bulletin/Stamp'
import { checkStamp } from '@/components/witness/ui'
import type { VerificationCheck } from '@/lib/api'
import { cn } from '@/lib/utils'
import { fieldLabel, fieldValue, useW } from '@/lib/witnessStrings'

/** One row per verified field. Rows are buttons when `onSelect` is given (evidence drawer). */
export function FieldRows({
  fields,
  onSelect,
  selected,
}: {
  fields: VerificationCheck[]
  onSelect?: (f: VerificationCheck) => void
  selected?: string | null
}) {
  const { wk } = useW()
  return (
    <ul className="grid gap-2" data-testid="field-rows">
      {fields.map((f) => {
        const value = fieldValue(f.field, f.claim, wk)
        const inner = (
          <>
            <span className="font-mono text-[0.6875rem] font-medium uppercase tracking-[0.08em] text-muted">
              {fieldLabel(f.field, wk)}
            </span>
            {value && <span className="font-serif text-xl leading-tight text-ink">{value}</span>}
            <StatusBadge status={f.status} />
            <span className="w-full border-t border-rule pt-1.5 text-sm text-body" lang="en">
              {f.reason}
            </span>
          </>
        )
        // Each row is a small story: 1.5px ink border, 8px status-coloured left stripe, 2px radius.
        const cls = cn(
          'flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[2px] border-[1.5px] border-l-8 border-ink bg-surface px-4 py-3 text-left',
          statusStripe(checkStamp(f.status)),
        )
        return (
          <li key={f.field} data-field={f.field}>
            {onSelect ? (
              <button
                type="button"
                className={cn(cls, 'min-h-12 hover:bg-paper-deep', selected === f.field && 'bg-paper-deep')}
                aria-expanded={selected === f.field}
                aria-controls="evidence-panel"
                onClick={() => onSelect(f)}
              >
                {inner}
              </button>
            ) : (
              <div className={cls}>{inner}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

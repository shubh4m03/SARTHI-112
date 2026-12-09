import { StepList } from '@/components/bulletin/StepList'
import { Call112 } from '@/components/Layout'
import { useW, type WKey } from '@/lib/witnessStrings'

const STEPS: WKey[] = ['stepUnderstand', 'stepEvidence', 'stepPrepare']

/** While the report is checked: a ruled three-step list (no progress bar) and Call 112. Static. */
export function Analyzing({ active }: { active: number }) {
  const { w } = useW()
  const labels = STEPS.map((s) => w(s))
  const at = Math.min(active, labels.length - 1)
  return (
    <section aria-labelledby="analyzing-h" className="grid gap-8 desk:max-w-[calc(66.666%-0.67rem)]">
      <header className="grid gap-3">
        <p className="label-caps text-muted">{w('analyzingKicker')}</p>
        <h1 id="analyzing-h" className="font-serif text-lead font-normal text-ink">
          {w('title')}
        </h1>
      </header>
      <div data-testid="witness-progress" aria-live="polite" className="grid gap-2 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
        <StepList steps={labels} current={active} label={w('analyzingKicker')} />
        <p className="sr-only">
          {String(at + 1).padStart(2, '0')} {labels[at]}: {w('stepNow')}
        </p>
      </div>
      <Call112 className="w-full sm:max-w-md" />
    </section>
  )
}

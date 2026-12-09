import { useC } from '@/components/card/strings'
import { StepList } from '@/components/Motion'
import { Panel, StepHeading } from '@/components/witness/ui'
import { useI18n, type StringKey } from '@/lib/i18n'

const STEPS: StringKey[] = ['stepUnderstand', 'stepChecking', 'stepDeciding']

/** Three-step progress list shown while a check runs. */
export function ProgressSteps({ active }: { active: number }) {
  const { t } = useI18n()
  return (
    <StepList
      testId="progress-steps"
      active={active}
      labels={STEPS.map((k) => t(k))}
      stateText={{ done: t('stepDone'), now: t('stepNow'), wait: t('stepWait') }}
    />
  )
}

/** 03 Result: what happens after Check, as a ruled list. While the check runs it shows live progress. */
export function ResultColumn({ active }: { active: number | null }) {
  const { t } = useI18n()
  const { c } = useC()
  return (
    <section aria-labelledby="check-result-h" className="grid content-start gap-3.5">
      <StepHeading n={3} id="check-result-h">
        {c('stepResult')}
      </StepHeading>
      <Panel>
        {active === null ? (
          <ol className="grid border-t border-ink">
            {STEPS.map((k, i) => (
              <li key={k} className="grid grid-cols-[2.5rem_1fr] gap-3 border-b border-rule py-[7px] text-[15px] text-body">
                <span aria-hidden="true" className="font-mono text-xs text-muted">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span>{t(k)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <ProgressSteps active={active} />
        )}
      </Panel>
    </section>
  )
}

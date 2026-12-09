import { useC } from '@/components/card/strings'
import { useI18n } from '@/lib/i18n'

export function CheckHeader() {
  const { t } = useI18n()
  const { c } = useC()
  // No bottom rule: the step list below opens with its own 1px rule (no doubled rules).
  return (
    <header className="grid gap-3">
      <p className="label-caps text-muted">{c('kindCheck')}</p>
      <h1 id="check-title" className="font-serif text-lead font-normal text-ink">
        {t('checkTitle')}
      </h1>
      <p className="max-w-[60ch] text-dek text-muted">{t('checkIntro')}</p>
    </header>
  )
}

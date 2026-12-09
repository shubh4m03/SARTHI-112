import { dateTimeFormat } from '@/lib/format'
import { useI18n } from '@/lib/i18n'

export function useDate() {
  const { lang } = useI18n()
  const fmt = dateTimeFormat(lang)
  return (iso: string) => fmt.format(new Date(iso))
}

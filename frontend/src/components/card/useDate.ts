import { useI18n } from '@/lib/i18n'

export function useDate() {
  const { lang } = useI18n()
  const fmt = new Intl.DateTimeFormat(`${lang}-IN`, { dateStyle: 'medium', timeStyle: 'short' })
  return (iso: string) => fmt.format(new Date(iso))
}

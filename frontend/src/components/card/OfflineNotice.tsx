import { WifiOff } from 'lucide-react'
import { useI18n, type Lang } from '@/lib/i18n'

/** "HH:MM" today; date and time when the last check was on another day (cards live 24 h). */
export function formatVerified(ms: number, lang: Lang): string {
  const d = new Date(ms)
  const today = d.toDateString() === new Date().toDateString()
  const opts: Intl.DateTimeFormatOptions = today
    ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
    : { dateStyle: 'medium', timeStyle: 'short' }
  return new Intl.DateTimeFormat(`${lang}-IN`, opts).format(d)
}

/** Offline notice. A polite live region that is always mounted, so it speaks once per transition. */
export function OfflineNotice({ offline, verifiedAt }: { offline: boolean; verifiedAt: number | null }) {
  const { t, lang } = useI18n()
  return (
    <output aria-live="polite" data-testid="offline-region" className="block">
      {offline && (
        <span
          data-testid="offline-notice"
          className="flex items-center gap-3 rounded-[2px] border-2 border-dashed border-ink bg-surface px-4 py-3 font-semibold text-ink"
        >
          <WifiOff aria-hidden="true" className="size-5 shrink-0" />
          {verifiedAt === null ? t('offlineNoticeUnknown') : t('offlineNotice').replace('{time}', formatVerified(verifiedAt, lang))}
        </span>
      )}
    </output>
  )
}

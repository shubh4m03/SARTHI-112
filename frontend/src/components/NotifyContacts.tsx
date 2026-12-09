import { MessageSquare, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { loadContacts, type Contact } from '@/lib/contacts'
import { useO } from '@/lib/offlineStrings'
import { buildSmsBody, detectPlatform, smsHref, type SmsSummary } from '@/lib/sms'

const primary =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-ink px-5 text-base font-semibold text-paper hover:bg-ink-soft'
const secondary =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-ink px-4 text-base font-semibold text-ink hover:bg-paper-deep'

/**
 * Opens the phone's SMS app with a short summary for the user's saved contacts.
 * Also renders a secondary "SMS 112 (where supported)" link: render this right after
 * <Call112 />, never instead of it. Nothing here talks to the server; contacts stay on the phone.
 */
export function NotifyContacts({ summary, contacts }: { summary: SmsSummary; contacts?: Contact[] }) {
  const { o } = useO()
  const list = contacts ?? loadContacts()
  const platform = detectPlatform()
  const body = buildSmsBody(summary)
  const links = list.length ? smsHref(list.map((c) => c.phone), body, platform) : []

  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <a href={smsHref(['112'], body, platform)[0]} className={`${secondary} justify-self-start`}>
          <MessageSquare aria-hidden="true" className="size-5" />
          {o('sms112')}
        </a>
        <p className="text-sm text-ink-soft">{o('sms112Note')}</p>
      </div>

      {list.length === 0 ? (
        <p className="text-base">
          {o('noContacts')}{' '}
          <Link to={{ pathname: '/offline', hash: 'contacts' }} className="inline-flex min-h-12 items-center font-semibold underline">
            {o('addContacts')}
          </Link>
        </p>
      ) : platform === 'ios' ? (
        <ul className="flex flex-wrap gap-2" aria-label={o('notify')}>
          {list.map((c, i) => (
            <li key={`${c.phone}-${i}`}>
              <a href={links[i]} className={primary}>
                <Users aria-hidden="true" className="size-5" />
                {o('textTo')} {c.name}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <a href={links[0]} className={`${primary} justify-self-start`}>
          <Users aria-hidden="true" className="size-5" />
          {o('notify')} ({list.length})
        </a>
      )}
      {list.length > 0 && (
        <>
          <p className="text-sm text-ink-soft">{o('notifyNote')}</p>
          <p className="rounded-lg border border-line bg-surface p-3 text-sm">
            <span className="font-semibold">{o('messagePreview')}:</span> {body}
          </p>
        </>
      )}
    </div>
  )
}

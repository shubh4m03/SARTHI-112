import { FileText, MapPin, Phone, Smartphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { MeshBlock } from '@/components/bulletin/MeshBlock'
import { statusStripe, type StampStatus } from '@/components/bulletin/Stamp'
import { Call112 } from '@/components/Layout'
import { NotifyContacts } from '@/components/NotifyContacts'
import { ContactsManager } from '@/components/offline/ContactsManager'
import { OfflineSection } from '@/components/offline/OfflineSection'
import { Button } from '@/components/ui/button'
import NUMBERS from '@/data/offline_numbers.json'
import { loadContacts, type Contact } from '@/lib/contacts'
import { FIRST_AID_TYPES, firstAidFor } from '@/lib/firstaid'
import { useO } from '@/lib/offlineStrings'
import { listSavedCards } from '@/lib/savedCards'
import type { SmsSummary } from '@/lib/sms'
import type { Verdict } from '@/lib/api'
import type { Lang } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type Gps = NonNullable<SmsSummary['gps']>
type Geo = { kind: 'idle' } | { kind: 'locating' } | { kind: 'ok'; gps: Gps } | { kind: 'failed' }

const pad = (n: number) => String(n).padStart(2, '0')

function verifiedLabel(ms: number, lang: string): string {
  const d = new Date(ms)
  const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d.toDateString() === new Date().toDateString()) return hhmm
  return `${d.toLocaleDateString(`${lang}-IN`, { day: 'numeric', month: 'short' })} ${hhmm}`
}

const KICKER: Record<Lang, string> = {
  en: 'Kept on this phone · Works on a weak network',
  hi: 'इसी फ़ोन पर रखा · कमज़ोर नेटवर्क पर भी चलता है',
  pa: 'ਇਸੇ ਫ਼ੋਨ ਉੱਤੇ ਰੱਖਿਆ · ਕਮਜ਼ੋਰ ਨੈੱਟਵਰਕ ਉੱਤੇ ਵੀ ਚੱਲਦਾ ਹੈ',
}

/** Stripe colour of a saved card: its verdict when it was last verified (never re-checked here). */
function savedStatus(verdict: Verdict | null): StampStatus {
  if (verdict === 'OFFICIAL_ACTIVE' || verdict === 'OFFICIAL_UPDATED') return 'VERIFIED'
  if (verdict === 'OFFICIAL_CANCELLED' || verdict === 'OFFICIAL_EXPIRED') return 'REVOKED'
  if (verdict === 'OFFICIAL_UPCOMING') return 'CORROBORATED'
  if (verdict === 'NO_OFFICIAL_MATCH' || verdict === 'CANNOT_CHECK') return 'UNCONFIRMED'
  return 'OFFLINE'
}

/** Offline help page: emergency numbers, contacts, location and saved cards. */
export default function Offline() {
  const { o, ok, lang } = useO()
  const { hash } = useLocation()
  const [contacts, setContacts] = useState<Contact[]>(loadContacts)
  const [geo, setGeo] = useState<Geo>({ kind: 'idle' })
  const [now, setNow] = useState(() => new Date())
  const [saved] = useState(listSavedCards)

  // Keep the SMS time current while the page stays open.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])

  // "/offline#contacts" (from NotifyContacts elsewhere) jumps to the contacts manager.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.focus()
  }, [hash])

  // Read on demand only. The position lives in this component's memory: not stored, not logged, not sent.
  function locate() {
    if (!('geolocation' in navigator)) {
      setGeo({ kind: 'failed' })
      return
    }
    setGeo({ kind: 'locating' })
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setNow(new Date())
        setGeo({ kind: 'ok', gps: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy } })
      },
      () => setGeo({ kind: 'failed' }),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    )
  }

  const summary: SmsSummary = { type: o('emergency'), gps: geo.kind === 'ok' ? geo.gps : null, time: now }

  return (
    <div className="grid gap-8">
      <header className="grid gap-2">
        <p className="label-caps flex flex-wrap items-baseline gap-2.5 text-muted">
          <span className="text-ink">SARTHI-112</span>
          <span>{KICKER[lang]}</span>
        </p>
        <h1 className="max-w-4xl font-serif text-lead font-normal">{o('title')}</h1>
        <p className="max-w-[60ch] text-dek text-muted">{o('intro')}</p>
      </header>

      {/* 8/4 broadsheet grid on wide screens. Numbers come second in reading order (phones get them
          right after Call 112) but sit in the side column on desktop. */}
      <div className="grid gap-y-10 desk:grid-cols-12 desk:items-start desk:gap-x-8">
        <OfflineSection n={1} id="call-h" title={o('callHeading')} variant="panel" className="desk:col-span-8 desk:row-start-1">
          <p className="max-w-prose text-base">{o('callBody')}</p>
          <Call112 className="justify-self-start" />
          <NotifyContacts summary={summary} contacts={contacts} />
          {contacts.length > 0 && (
            <div className="grid gap-2 border-t border-rule pt-3">
              <Button
                variant="outline"
                className="justify-self-start"
                onClick={locate}
                disabled={geo.kind === 'locating'}
                aria-describedby="loc-privacy"
              >
                <MapPin aria-hidden="true" className="size-5" />
                {o('sendLocation')}
              </Button>
              <p id="loc-privacy" className="text-sm text-muted">
                {o('locationPrivacy')}
              </p>
              <output aria-live="polite" className="block min-h-6 text-base">
                {geo.kind === 'locating'
                  ? o('locating')
                  : geo.kind === 'ok'
                    ? o('locationAdded')
                    : geo.kind === 'failed'
                      ? o('locationFailed')
                      : ''}
              </output>
            </div>
          )}
        </OfflineSection>

        <div className="grid min-w-0 content-start gap-y-8 desk:col-span-4 desk:col-start-9 desk:row-span-5 desk:row-start-1">
          <OfflineSection n={2} id="numbers-h" title={o('numbersHeading')} variant="numbers">
            <ul className="grid">
              {NUMBERS.map((n) => (
                <li key={n.number} className="grid border-b border-rule py-[7px]">
                  {/* The number leads the link text (read first); the reference prints it on the right. */}
                  <a
                    href={`tel:${n.number.replace(/\D/g, '')}`}
                    className="flex min-h-11 items-baseline justify-between gap-3 text-[0.9375rem] font-semibold no-underline hover:underline"
                  >
                    <span className="order-last font-mono text-lg font-medium tabular-nums">{n.number}</span>{' '}
                    <span>{n.label[lang]}</span>
                  </a>
                  <p className="text-xs text-muted">{n.note[lang]}</p>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted">{o('numbersNote')}</p>
          </OfflineSection>
          <MeshBlock headingLevel={2} className="my-0" />
        </div>

        <OfflineSection n={3} id="aid-h" title={o('firstAidHeading')} className="desk:col-span-8">
          <p className="max-w-prose text-base text-muted">{o('firstAidIntro')}</p>
          <div className="grid border-b border-rule">
            {FIRST_AID_TYPES.map((type, i) => {
              const aid = firstAidFor(type, lang)
              if (!aid) return null
              return (
                <details key={type} className="group border-t border-rule first:border-t-0">
                  <summary className="flex min-h-12 cursor-pointer list-none items-baseline gap-3 py-3 font-serif text-act hover:underline [&::-webkit-details-marker]:hidden">
                    <span aria-hidden="true" className="label-caps self-center text-muted">
                      {String.fromCharCode(65 + i)}
                    </span>
                    <span className="flex-1">{ok(`aid_${type}`, type)}</span>
                    <span aria-hidden="true" className="px-2 font-mono text-base text-muted group-open:hidden">
                      +
                    </span>
                    <span aria-hidden="true" className="hidden px-2 font-mono text-base text-muted group-open:inline">
                      &minus;
                    </span>
                  </summary>
                  <ol className="grid list-decimal gap-1.5 pb-4 pl-12 pr-4 text-base marker:font-mono marker:text-muted">
                    {aid.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                </details>
              )
            })}
          </div>
          <p className="text-sm text-muted">{firstAidFor('GENERAL', lang)?.attribution}</p>
        </OfflineSection>

        <OfflineSection n={4} id="shortcut-h" title={o('shortcutHeading')} className="desk:col-span-8">
          <ul className="grid border-b border-rule text-base">
            <li className="flex gap-3 border-t border-rule py-3 first:border-t-0">
              <Smartphone aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted" />
              {o('shortcutSmart')}
            </li>
            <li className="flex gap-3 border-t border-rule py-3">
              <Phone aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted" />
              {o('shortcutFeature')}
            </li>
          </ul>
          <p className="text-sm text-muted">{o('shortcutVerify')}</p>
        </OfflineSection>

        <OfflineSection n={5} id="saved-h" title={o('savedHeading')} className="desk:col-span-8">
          {saved.length === 0 ? (
            <p className="text-base text-muted">{o('savedNone')}</p>
          ) : (
            <>
              <p className="text-sm text-muted">{o('savedNote')}</p>
              <ul className="grid gap-3">
                {saved.map((s) => {
                  const status = savedStatus(s.card.verdict)
                  return (
                    <li key={s.id}>
                      <Link
                        to={`/c/${s.id}`}
                        className={cn(
                          'act-link flex min-h-12 items-start gap-3 rounded-[2px] border-[1.5px] border-l-8 border-ink bg-surface px-4 py-3 no-underline',
                          statusStripe(status),
                        )}
                      >
                        <FileText aria-hidden="true" className="mt-1 size-5 shrink-0 text-muted" />
                        <span className="grid">
                          <span className="font-serif text-card">
                            {s.card.official?.headline || o(s.card.kind === 'witness' ? 'cardWitness' : 'cardCheck')}
                          </span>
                          <span className="font-mono text-xs uppercase tracking-[0.04em] text-muted">
                            {o('lastVerified')} {verifiedLabel(s.verifiedAt, lang)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </OfflineSection>

        <ContactsManager n={6} contacts={contacts} setContacts={setContacts} className="desk:col-span-8" />
      </div>
    </div>
  )
}

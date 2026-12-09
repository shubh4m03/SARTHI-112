import { FileText, MapPin, Phone, Smartphone, Trash2, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Call112 } from '@/components/Layout'
import { NotifyContacts } from '@/components/NotifyContacts'
import { Button } from '@/components/ui/button'
import NUMBERS from '@/data/offline_numbers.json'
import {
  clearContacts,
  loadContacts,
  MAX_CONTACTS,
  MAX_NAME,
  normalizeIndianPhone,
  saveContacts,
  type Contact,
} from '@/lib/contacts'
import { FIRST_AID_TYPES, firstAidFor } from '@/lib/firstaid'
import { useO } from '@/lib/offlineStrings'
import { listSavedCards } from '@/lib/savedCards'
import type { SmsSummary } from '@/lib/sms'

type Gps = NonNullable<SmsSummary['gps']>
type Geo = { kind: 'idle' } | { kind: 'locating' } | { kind: 'ok'; gps: Gps } | { kind: 'failed' }

const h2 = 'font-serif text-2xl font-semibold outline-none'
const field = 'min-h-12 w-full rounded-xl border-2 border-field bg-surface px-3 text-lg'
const pad = (n: number) => String(n).padStart(2, '0')

function verifiedLabel(ms: number, lang: string): string {
  const d = new Date(ms)
  const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d.toDateString() === new Date().toDateString()) return hhmm
  return `${d.toLocaleDateString(`${lang}-IN`, { day: 'numeric', month: 'short' })} ${hhmm}`
}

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
    <div className="grid gap-10">
      <div className="grid gap-2">
        <h1 className="font-serif text-3xl font-semibold sm:text-4xl">{o('title')}</h1>
        <p className="text-lg text-ink-soft">{o('intro')}</p>
      </div>

      <section aria-labelledby="call-h" className="certificate grid gap-4 rounded-[var(--radius-card)] p-5">
        <h2 id="call-h" className={h2}>
          {o('callHeading')}
        </h2>
        <p className="text-base">{o('callBody')}</p>
        <Call112 className="justify-self-start" />
        <NotifyContacts summary={summary} contacts={contacts} />
        {contacts.length > 0 && (
          <div className="grid gap-2">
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
            <p id="loc-privacy" className="text-sm text-ink-soft">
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
      </section>

      <section aria-labelledby="numbers-h" className="grid gap-3">
        <h2 id="numbers-h" className={h2}>
          {o('numbersHeading')}
        </h2>
        <p className="text-base text-ink-soft">{o('numbersNote')}</p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {NUMBERS.map((n) => (
            <li key={n.number} className="grid gap-1 rounded-xl border border-line bg-surface p-3">
              <a
                href={`tel:${n.number.replace(/\D/g, '')}`}
                className="inline-flex min-h-12 flex-wrap items-center gap-x-3 font-semibold hover:underline"
              >
                <Phone aria-hidden="true" className="size-5 shrink-0" />
                <span className="text-2xl tabular-nums">{n.number}</span>{' '}
                <span className="text-lg">{n.label[lang]}</span>
              </a>
              <p className="text-sm text-ink-soft">{n.note[lang]}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="shortcut-h" className="grid gap-3">
        <h2 id="shortcut-h" className={h2}>
          {o('shortcutHeading')}
        </h2>
        <ul className="grid gap-2 text-base">
          <li className="flex gap-2">
            <Smartphone aria-hidden="true" className="mt-1 size-5 shrink-0" />
            {o('shortcutSmart')}
          </li>
          <li className="flex gap-2">
            <Phone aria-hidden="true" className="mt-1 size-5 shrink-0" />
            {o('shortcutFeature')}
          </li>
        </ul>
        <p className="text-sm text-ink-soft">{o('shortcutVerify')}</p>
      </section>

      <section aria-labelledby="aid-h" className="grid gap-3">
        <h2 id="aid-h" className={h2}>
          {o('firstAidHeading')}
        </h2>
        <p className="text-base text-ink-soft">{o('firstAidIntro')}</p>
        <div className="grid gap-2">
          {FIRST_AID_TYPES.map((type) => {
            const aid = firstAidFor(type, lang)
            if (!aid) return null
            return (
              <details key={type} className="rounded-xl border border-line bg-surface">
                <summary className="min-h-12 cursor-pointer px-4 py-3 text-lg font-semibold">
                  {ok(`aid_${type}`, type)}
                </summary>
                <ol className="list-decimal grid gap-1 px-4 pb-4 pl-10 text-base">
                  {aid.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              </details>
            )
          })}
        </div>
        <p className="text-sm text-ink-soft">{firstAidFor('GENERAL', lang)?.attribution}</p>
      </section>

      <section aria-labelledby="saved-h" className="grid gap-3">
        <h2 id="saved-h" className={h2}>
          {o('savedHeading')}
        </h2>
        {saved.length === 0 ? (
          <p className="text-base text-ink-soft">{o('savedNone')}</p>
        ) : (
          <>
            <p className="text-sm text-ink-soft">{o('savedNote')}</p>
            <ul className="grid gap-2">
              {saved.map((s) => (
                <li key={s.id}>
                  <Link
                    to={`/c/${s.id}`}
                    className="flex min-h-12 items-start gap-3 rounded-xl border border-line bg-surface p-3 hover:bg-paper-deep"
                  >
                    <FileText aria-hidden="true" className="mt-1 size-5 shrink-0" />
                    <span className="grid">
                      <span className="font-semibold">
                        {s.card.official?.headline || o(s.card.kind === 'witness' ? 'cardWitness' : 'cardCheck')}
                      </span>
                      <span className="text-sm text-ink-soft">
                        {o('lastVerified')} {verifiedLabel(s.verifiedAt, lang)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <ContactsManager contacts={contacts} setContacts={setContacts} />
    </div>
  )
}

function ContactsManager({ contacts, setContacts }: { contacts: Contact[]; setContacts: (c: Contact[]) => void }) {
  const { o } = useO()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [errors, setErrors] = useState({ name: false, phone: false })
  const [confirming, setConfirming] = useState(false)
  const [status, setStatus] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)
  const clearRef = useRef<HTMLButtonElement>(null)
  const removeRefs = useRef<(HTMLButtonElement | null)[]>([])
  // Where focus goes after the focused control leaves the DOM (keyboard and TalkBack users).
  const [focusTo, setFocusTo] = useState<{ kind: 'remove'; index: number } | { kind: 'heading' | 'confirm' | 'clear' | 'name' } | null>(
    null,
  )

  useEffect(() => {
    if (!focusTo) return
    if (focusTo.kind === 'remove') (removeRefs.current[focusTo.index] ?? headingRef.current)?.focus()
    else if (focusTo.kind === 'confirm') confirmRef.current?.focus()
    else if (focusTo.kind === 'clear') clearRef.current?.focus()
    else if (focusTo.kind === 'name') (nameRef.current ?? headingRef.current)?.focus()
    else headingRef.current?.focus()
    setFocusTo(null)
  }, [focusTo])

  function update(next: Contact[]) {
    saveContacts(next)
    setContacts(next)
  }

  function remove(i: number) {
    const gone = contacts[i]
    const next = contacts.filter((_, j) => j !== i)
    update(next)
    setStatus(`${o('removed')} ${gone.name}`)
    setFocusTo(next.length ? { kind: 'remove', index: Math.min(i, next.length - 1) } : { kind: 'heading' })
  }

  function add(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    const p = normalizeIndianPhone(phone)
    setErrors({ name: !n, phone: !p })
    if (!n) return nameRef.current?.focus()
    if (!p) return phoneRef.current?.focus()
    const next = [...contacts, { name: n, phone: p }]
    update(next)
    setName('')
    setPhone('')
    setStatus(`${o('added')} ${n}`)
    // The form (and its focused submit button) is replaced once the list is full.
    setFocusTo(next.length >= MAX_CONTACTS ? { kind: 'heading' } : { kind: 'name' })
  }

  function clearAll() {
    clearContacts()
    setContacts([])
    setConfirming(false)
    setStatus(o('cleared'))
    setFocusTo({ kind: 'heading' })
  }

  return (
    <section aria-labelledby="contacts" className="grid gap-4">
      <h2 id="contacts" ref={headingRef} tabIndex={-1} className={h2}>
        {o('contactsHeading')}
      </h2>
      <p className="text-base font-semibold">{o('contactsPrivacy')}</p>

      {contacts.length > 0 && (
        <ul className="grid gap-2">
          {contacts.map((c, i) => (
            <li
              key={`${c.phone}-${i}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-3"
            >
              <span className="grid">
                <span className="font-semibold">{c.name}</span>
                <span className="text-ink-soft tabular-nums">{c.phone}</span>
              </span>
              <Button
                variant="ghost"
                aria-label={`${o('remove')} ${c.name}`}
                ref={(el) => {
                  removeRefs.current[i] = el
                }}
                onClick={() => remove(i)}
              >
                <Trash2 aria-hidden="true" className="size-5" />
                {o('remove')}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {contacts.length < MAX_CONTACTS ? (
        <form onSubmit={add} noValidate className="grid gap-3 rounded-xl border border-line p-4">
          <p className="text-sm text-ink-soft">{o('contactsLimit')}</p>
          <div className="grid gap-1">
            <label htmlFor="contact-name" className="font-semibold">
              {o('nameLabel')}
            </label>
            <input
              id="contact-name"
              ref={nameRef}
              value={name}
              maxLength={MAX_NAME}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
              aria-invalid={errors.name || undefined}
              aria-describedby={errors.name ? 'contact-name-error' : undefined}
              className={field}
            />
            {errors.name && (
              <p id="contact-name-error" className="text-base font-semibold text-sos">
                {o('errName')}
              </p>
            )}
          </div>
          <div className="grid gap-1">
            <label htmlFor="contact-phone" className="font-semibold">
              {o('phoneLabel')}
            </label>
            <p id="contact-phone-help" className="text-sm text-ink-soft">
              {o('phoneHelp')}
            </p>
            <input
              id="contact-phone"
              ref={phoneRef}
              type="tel"
              inputMode="tel"
              value={phone}
              maxLength={20}
              autoComplete="off"
              onChange={(e) => setPhone(e.target.value)}
              aria-invalid={errors.phone || undefined}
              aria-describedby={errors.phone ? 'contact-phone-help contact-phone-error' : 'contact-phone-help'}
              className={field}
            />
            {errors.phone && (
              <p id="contact-phone-error" className="text-base font-semibold text-sos">
                {o('errPhone')}
              </p>
            )}
          </div>
          <Button type="submit" className="justify-self-start">
            <UserPlus aria-hidden="true" className="size-5" />
            {o('add')}
          </Button>
        </form>
      ) : (
        <p className="text-base">{o('full')}</p>
      )}

      {contacts.length > 0 &&
        (confirming ? (
          <div className="grid gap-2 rounded-xl border-2 border-sos p-4">
            <p className="font-semibold">{o('confirmClear')}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" ref={confirmRef} onClick={clearAll}>
                {o('confirmYes')}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setConfirming(false)
                  setFocusTo({ kind: 'clear' })
                }}
              >
                {o('cancel')}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="outline"
            ref={clearRef}
            className="justify-self-start"
            onClick={() => {
              setConfirming(true)
              setFocusTo({ kind: 'confirm' })
            }}
          >
            {o('clearAll')}
          </Button>
        ))}
      <output aria-live="polite" className="block min-h-6 text-base">
        {status}
      </output>
    </section>
  )
}

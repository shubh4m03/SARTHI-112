import { Trash2, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { clearContacts, MAX_CONTACTS, MAX_NAME, normalizeIndianPhone, saveContacts, type Contact } from '@/lib/contacts'
import { useO } from '@/lib/offlineStrings'
import { OfflineSection } from './OfflineSection'

/** Contacts: add, remove and clear the emergency contacts kept on this phone only. */
export function ContactsManager({
  n,
  contacts,
  setContacts,
  className,
}: {
  n: number
  contacts: Contact[]
  setContacts: (c: Contact[]) => void
  className?: string
}) {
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
    const nm = name.trim()
    const p = normalizeIndianPhone(phone)
    setErrors({ name: !nm, phone: !p })
    if (!nm) return nameRef.current?.focus()
    if (!p) return phoneRef.current?.focus()
    const next = [...contacts, { name: nm, phone: p }]
    update(next)
    setName('')
    setPhone('')
    setStatus(`${o('added')} ${nm}`)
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
    <OfflineSection n={n} id="contacts" title={o('contactsHeading')} headingRef={headingRef} className={className}>
      <p className="text-base font-semibold">{o('contactsPrivacy')}</p>

      {contacts.length > 0 && (
        <ul className="grid border-b border-rule border-t-2 border-t-ink">
          {contacts.map((c, i) => (
            <li key={`${c.phone}-${i}`} className="flex flex-wrap items-center justify-between gap-2 border-t border-rule py-3 first:border-t-0">
              <span className="grid">
                <span className="font-semibold">{c.name}</span>
                <span className="font-mono text-sm text-muted tabular-nums">{c.phone}</span>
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
        <form onSubmit={add} noValidate className="grid max-w-xl gap-4 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
          <p className="label-caps text-muted">{o('contactsLimit')}</p>
          <div className="grid gap-1.5">
            <Label htmlFor="contact-name">{o('nameLabel')}</Label>
            <Input
              id="contact-name"
              ref={nameRef}
              value={name}
              maxLength={MAX_NAME}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
              aria-invalid={errors.name || undefined}
              aria-describedby={errors.name ? 'contact-name-error' : undefined}
              className="border-field"
            />
            {errors.name && (
              <p id="contact-name-error" className="text-base font-semibold text-st-revoked">
                {o('errName')}
              </p>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="contact-phone">{o('phoneLabel')}</Label>
            <p id="contact-phone-help" className="text-sm text-ink-soft">
              {o('phoneHelp')}
            </p>
            <Input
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
              className="border-field font-mono"
            />
            {errors.phone && (
              <p id="contact-phone-error" className="text-base font-semibold text-st-revoked">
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
          <div className="grid max-w-xl gap-3 rounded-[2px] border-2 border-l-8 border-st-revoked bg-surface p-4">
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
    </OfflineSection>
  )
}

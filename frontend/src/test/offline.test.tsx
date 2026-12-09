import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import { resetAppConfigCache } from '@/components/bulletin/useAppConfig'
import { NotifyContacts } from '@/components/NotifyContacts'
import NUMBERS from '@/data/offline_numbers.json'
import { loadContacts, saveContacts } from '@/lib/contacts'
import { saveCard } from '@/lib/savedCards'
import Offline from '@/pages/Offline'
import { makeCard } from './fixtures'
import { renderPage } from './render'

const CONTACTS = [
  { name: 'Asha Verma', phone: '+919876543210' },
  { name: 'Ravi Kumar', phone: '+918765432109' },
]
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'

function renderOffline() {
  return renderPage(<Offline />, '/offline', '/offline')
}

function mockGeolocation(impl: (ok: PositionCallback, fail: PositionErrorCallback, opts?: PositionOptions) => void) {
  const getCurrentPosition = vi.fn(impl)
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
  return getCurrentPosition
}

const position = (lat: number, lng: number, accuracy: number) =>
  ({ coords: { latitude: lat, longitude: lng, accuracy } }) as GeolocationPosition

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'geolocation')
})

describe('Offline page', () => {
  it('shows Call 112, the SMS 112 link next to it, and the header link', () => {
    renderOffline()
    const calls = screen.getAllByTestId('call-112')
    expect(calls.length).toBeGreaterThanOrEqual(2)
    for (const c of calls) {
      expect(c).toHaveAttribute('href', 'tel:112')
      expect(c).toBeVisible()
    }
    const section = screen.getByRole('region', { name: 'Call 112 first' })
    expect(within(section).getByTestId('call-112')).toBeInTheDocument()
    const sms = within(section).getByRole('link', { name: 'SMS 112 (where supported)' })
    expect(sms.getAttribute('href')).toMatch(/^sms:112\?body=%5BSARTHI-112%5D%20Emergency\./)
    expect(screen.getByRole('link', { name: 'Offline help' })).toHaveAttribute('href', '/offline')
  })

  it('has no axe violations, empty and filled', async () => {
    const { container, unmount } = renderOffline()
    expect(await axe(container)).toHaveNoViolations()
    unmount()
    saveContacts(CONTACTS)
    saveCard('abc123def456ghij', makeCard({ expire_at: '2099-01-01T00:00:00Z' }), Date.now())
    const filled = renderOffline()
    expect(await axe(filled.container)).toHaveNoViolations()
  })

  it('lists every emergency number as a tel: link with a verify-locally note', () => {
    renderOffline()
    const list = within(screen.getByRole('region', { name: 'Emergency numbers' })).getAllByRole('listitem')
    expect(list).toHaveLength(NUMBERS.length)
    for (const n of NUMBERS) {
      const link = screen.getByRole('link', { name: new RegExp(`^${n.number} `) })
      expect(link).toHaveAttribute('href', `tel:${n.number.replace(/\D/g, '')}`)
      expect(n.note.en).toMatch(/verify locally/)
      expect(n.note.hi).toMatch(/स्थानीय रूप से पुष्टि/)
      expect(n.note.pa).toMatch(/ਸਥਾਨਕ ਤੌਰ ਤੇ ਪੁਸ਼ਟੀ/)
    }
    expect(screen.getByRole('link', { name: /^011-1078 / })).toHaveAttribute('href', 'tel:0111078')
    expect(screen.getByRole('link', { name: /^108 Ambulance/ })).toBeInTheDocument()
  })

  it('shows the panic-shortcut guide as advice to check on your own phone', () => {
    renderOffline()
    const section = screen.getByRole('region', { name: 'Phone panic shortcuts' })
    expect(section).toHaveTextContent('power button 3 times')
    expect(section).toHaveTextContent('5 times')
    expect(section).toHaveTextContent('long-press 5 or 9')
    expect(section).toHaveTextContent('Check it on your own phone')
  })

  it('shows curated first aid with attribution, in Hindi too', async () => {
    const user = userEvent.setup()
    const { unmount } = renderOffline()
    const section = screen.getByRole('region', { name: 'First aid while you wait' })
    await user.click(within(section).getByText('Road crash'))
    expect(within(section).getByText("Don't remove a rider's helmet.")).toBeVisible()
    expect(section).toHaveTextContent('Indian Red Cross Society')
    unmount()

    localStorage.setItem('lang', 'hi')
    renderOffline()
    const hi = screen.getByRole('region', { name: 'मदद आने तक प्राथमिक उपचार' })
    expect(within(hi).getByText('सड़क दुर्घटना')).toBeInTheDocument()
    expect(hi).toHaveTextContent('भारतीय रेड क्रॉस')
    expect(screen.getByRole('link', { name: 'ऑफ़लाइन मदद' })).toHaveAttribute('href', '/offline')
  })

  it('lists saved cards with a link and the last-verified time', () => {
    saveCard('abc123def456ghij', makeCard({ expire_at: '2099-01-01T00:00:00Z' }), new Date().setHours(9, 7, 0, 0))
    renderOffline()
    const link = screen.getByRole('link', { name: /Flood warning: Sutlej rising near Ludhiana/ })
    expect(link).toHaveAttribute('href', '/c/abc123def456ghij')
    expect(link).toHaveTextContent('Last verified 09:07')
  })
})

describe('Contacts manager', () => {
  it('validates the phone inline, adds and removes contacts', async () => {
    const user = userEvent.setup()
    renderOffline()
    await user.type(screen.getByLabelText('Name'), 'Asha Verma')
    const phone = screen.getByLabelText('Phone number')
    await user.type(phone, '12345')
    await user.click(screen.getByRole('button', { name: 'Add contact' }))
    expect(phone).toHaveAttribute('aria-invalid', 'true')
    expect(phone.getAttribute('aria-describedby')).toContain('contact-phone-error')
    expect(document.getElementById('contact-phone-error')).toHaveTextContent('valid Indian phone number')
    expect(phone).toHaveFocus()
    expect(loadContacts()).toEqual([])

    await user.clear(phone)
    await user.type(phone, '98765 43210')
    await user.click(screen.getByRole('button', { name: 'Add contact' }))
    expect(loadContacts()).toEqual([{ name: 'Asha Verma', phone: '+919876543210' }])
    expect(phone).not.toHaveAttribute('aria-invalid')
    expect(screen.getByText('Saved only on this phone. Never sent to SARTHI-112.')).toBeInTheDocument()
    expect(screen.getByText('Added Asha Verma')).toBeInTheDocument()
    expect(screen.getByLabelText('Name')).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Remove Asha Verma' }))
    expect(loadContacts()).toEqual([])
    // The focused button left the DOM: focus goes to the heading, and the removal is announced.
    expect(screen.getByRole('heading', { name: 'Emergency contacts' })).toHaveFocus()
    expect(screen.getByText('Removed Asha Verma')).toBeInTheDocument()
  })

  it('removing a contact moves focus to the next Remove button', async () => {
    saveContacts(CONTACTS)
    const user = userEvent.setup()
    renderOffline()
    const [first] = screen.getAllByRole('button', { name: /^Remove / })
    await user.click(first)
    expect(screen.getAllByRole('button', { name: /^Remove / })[0]).toHaveFocus()
  })

  it('adding the 5th contact moves focus to the heading', async () => {
    saveContacts(Array.from({ length: 4 }, (_, i) => ({ name: `P${i}`, phone: `98765432${10 + i}` })))
    const user = userEvent.setup()
    renderOffline()
    await user.type(screen.getByLabelText('Name'), 'Fifth')
    await user.type(screen.getByLabelText('Phone number'), '9876543299')
    await user.click(screen.getByRole('button', { name: 'Add contact' }))
    expect(screen.queryByLabelText('Name')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Emergency contacts' })).toHaveFocus()
  })

  it('requires a name', async () => {
    const user = userEvent.setup()
    renderOffline()
    await user.type(screen.getByLabelText('Phone number'), '9876543210')
    await user.click(screen.getByRole('button', { name: 'Add contact' }))
    expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Enter a name.')
    expect(loadContacts()).toEqual([])
  })

  it('stops at 5 contacts', () => {
    saveContacts(Array.from({ length: 5 }, (_, i) => ({ name: `P${i}`, phone: `98765432${10 + i}` })))
    renderOffline()
    expect(screen.queryByLabelText('Name')).toBeNull()
    expect(screen.getByText(/You have saved 5 contacts/)).toBeInTheDocument()
  })

  it('clear all needs an inline confirm step', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm')
    saveContacts(CONTACTS)
    const user = userEvent.setup()
    renderOffline()
    await user.click(screen.getByRole('button', { name: 'Clear all contacts' }))
    expect(screen.getByRole('button', { name: 'Yes, delete all' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(loadContacts()).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Clear all contacts' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Clear all contacts' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete all' }))
    expect(loadContacts()).toEqual([])
    expect(screen.getByText('All contacts deleted.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Emergency contacts' })).toHaveFocus()
    expect(confirmSpy).not.toHaveBeenCalled()
  })
})

describe('NotifyContacts', () => {
  const summary = { type: 'Fire', place: 'Model Town', time: new Date(2026, 11, 9, 7, 5) }

  it('links to /offline to add contacts when none are saved', async () => {
    const user = userEvent.setup()
    renderOffline()
    await user.click(screen.getByRole('link', { name: 'Add emergency contacts' }))
    expect(screen.getByRole('heading', { name: 'Emergency contacts' })).toHaveFocus()
  })

  it('Android/other: one link with all contacts', () => {
    saveContacts(CONTACTS)
    renderPage(<NotifyContacts summary={summary} />)
    const link = screen.getByRole('link', { name: /Notify my contacts/ })
    expect(link.getAttribute('href')).toBe(
      `sms:+919876543210,+918765432109?body=${encodeURIComponent('[SARTHI-112] Fire near Model Town. Time: 07:05. Sent from my phone.')}`,
    )
    expect(screen.getByRole('link', { name: 'SMS 112 (where supported)' }).getAttribute('href')).toMatch(/^sms:112\?body=/)
  })

  it('iOS: one button per contact', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    saveContacts(CONTACTS)
    renderPage(<NotifyContacts summary={summary} />)
    expect(screen.getByRole('link', { name: 'Send SMS to Asha Verma' }).getAttribute('href')).toMatch(
      /^sms:\+919876543210&body=/,
    )
    expect(screen.getByRole('link', { name: 'Send SMS to Ravi Kumar' }).getAttribute('href')).toMatch(
      /^sms:\+918765432109&body=/,
    )
    expect(screen.queryByRole('link', { name: /Notify my contacts/ })).toBeNull()
  })

  it('reads GPS only on button press, with an 8 s timeout, and adds it to the message', async () => {
    const geo = mockGeolocation((ok) => ok(position(30.9, 75.85, 20)))
    saveContacts(CONTACTS)
    const user = userEvent.setup()
    renderOffline()
    expect(geo).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Send my location to contacts' }))
    expect(geo).toHaveBeenCalledTimes(1)
    expect(geo.mock.calls[0][2]).toMatchObject({ timeout: 8000 })
    expect(await screen.findByText(/Location added to the message/)).toBeInTheDocument()
    const href = screen.getByRole('link', { name: /Notify my contacts/ }).getAttribute('href') ?? ''
    expect(decodeURIComponent(href)).toContain('GPS: 30.90000,75.85000 (±20 m).')
    expect(JSON.stringify(localStorage)).not.toContain('30.9')
  })

  it('says so when location fails', async () => {
    mockGeolocation((_ok, fail) => fail({ code: 1 } as GeolocationPositionError))
    saveContacts(CONTACTS)
    const user = userEvent.setup()
    renderOffline()
    await user.click(screen.getByRole('button', { name: 'Send my location to contacts' }))
    expect(await screen.findByText(/Could not get your location/)).toBeInTheDocument()
    expect(screen.getAllByTestId('call-112')[0]).toHaveAttribute('href', 'tel:112')
  })
})

describe('Privacy', () => {
  it('contacts are never included in any fetch body, url or headers, and never logged', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchSpy)
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    )
    mockGeolocation((ok) => ok(position(30.9, 75.85, 20)))
    // Stop jsdom trying to navigate to sms:/tel: links.
    const block = (e: Event) => e.preventDefault()
    document.addEventListener('click', block)
    saveContacts(CONTACTS)
    const user = userEvent.setup()
    renderOffline()

    await user.type(screen.getByLabelText('Name'), 'Meena Devi')
    await user.type(screen.getByLabelText('Phone number'), '7012345678')
    await user.click(screen.getByRole('button', { name: 'Add contact' }))
    await user.click(screen.getByRole('button', { name: 'Send my location to contacts' }))
    await screen.findByText(/Location added/)
    for (const el of document.querySelectorAll('summary')) await user.click(el)
    for (const a of screen.getAllByRole('link')) {
      if (/^(sms|tel):/.test(a.getAttribute('href') ?? '')) await user.click(a)
    }
    renderPage(<NotifyContacts summary={{ type: 'Fire', time: new Date() }} />)
    for (const a of screen.getAllByRole('link', { name: /Notify my contacts/ })) await user.click(a)
    await user.click(screen.getByRole('button', { name: 'Clear all contacts' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete all' }))
    document.removeEventListener('click', block)

    const secrets = ['Asha', 'Ravi', 'Meena', '9876543210', '8765432109', '7012345678']
    for (const [url, init] of fetchSpy.mock.calls as [RequestInfo | URL, RequestInit | undefined][]) {
      const dump = [String(url), String(init?.body ?? ''), JSON.stringify(init?.headers ?? {})].join(' ')
      for (const s of secrets) expect(dump).not.toContain(s)
    }
    for (const spy of logs) {
      for (const args of spy.mock.calls) for (const s of secrets) expect(JSON.stringify(args)).not.toContain(s)
    }
    vi.unstubAllGlobals()
  })
})

describe('Mesh mode on /offline', () => {
  afterEach(() => {
    resetAppConfigCache()
    vi.unstubAllGlobals()
  })

  it('is hidden when the backend reports no APK', async () => {
    resetAppConfigCache()
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ android_apk: null }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    renderOffline()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/app-config', {}))
    expect(screen.queryByTestId('mesh-block')).toBeNull()
  })

  it('shows the download, labels, full SHA-256 and attribution when configured', async () => {
    resetAppConfigCache()
    const SHA = 'b'.repeat(64)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ android_apk: { url: 'https://example.org/sarthi.apk', sha256: SHA } }), { status: 200 }),
      ),
    )
    const { container } = renderOffline()
    const block = await screen.findByTestId('mesh-block')
    expect(within(block).getByRole('heading', { level: 2 })).toHaveTextContent('Pass verified cards phone-to-phone over Bluetooth')
    const dl = within(block).getByTestId('mesh-download')
    expect(dl).toHaveAttribute('href', 'https://example.org/sarthi.apk')
    expect(dl).toHaveAttribute('rel', 'noopener')
    expect(within(block).getByTestId('mesh-sha')).toHaveTextContent(`SHA-256: ${SHA}`)
    expect(block).toHaveTextContent(
      'SARTHI-112 Mesh is built on protestchat, an open-source BLE mesh messenger (MIT licence), extended during this hackathon to relay and verify SARTHI-112 cards.',
    )
    expect(await axe(container)).toHaveNoViolations()
  })
})

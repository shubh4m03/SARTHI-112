import { act, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { axe } from 'vitest-axe'
import { resetAppConfigCache } from '@/components/bulletin/useAppConfig'
import type { CardView } from '@/lib/api'
import { getSavedCard, saveCard } from '@/lib/savedCards'
import { POLL_MS } from '@/lib/useLiveCard'
import { I18nProvider } from '@/lib/i18n'
import CardPage, { CardBody, formatVerified } from '@/pages/CardPage'
import { MemoryRouter } from 'react-router-dom'
import { jsonResponse, makeCard as baseCard } from './fixtures'
import { renderPage } from './render'

const ID = 'abc123def456ghij'
const makeCard = (o: Partial<CardView> = {}) =>
  baseCard({ expire_at: new Date(Date.now() + 86_400_000).toISOString(), ...o })

function expectCall112() {
  const call = screen.getAllByRole('link').find((a) => a.getAttribute('href') === 'tel:112')
  expect(call).toBeDefined()
  expect(call).toBeVisible()
  expect(call).not.toHaveAttribute('aria-disabled')
}

function cachedResponse(card: CardView, fetchedAt: number) {
  return new Response(JSON.stringify(card), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ETag: '"e1"', 'x-from-cache': '1', 'x-fetched-at': String(fetchedAt) },
  })
}

const open = () => renderPage(<CardPage />, `/c/${ID}`, '/c/:id')
const tick = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(POLL_MS)
  })

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('offline overlay on the live card', () => {
  it('a failed poll greys the status, shows the last-verified time and keeps Call 112', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(makeCard(), { etag: '"e1"' }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
    vi.stubGlobal('fetch', fetchMock)
    const { container } = open()
    expect(await screen.findByTestId('verdict-stamp')).toHaveTextContent('Official alert active')
    expect(screen.queryByTestId('offline-notice')).toBeNull()
    const verifiedAt = getSavedCard(ID)!.verifiedAt

    await tick()
    const notice = await screen.findByTestId('offline-notice')
    expect(notice).toHaveTextContent(`Last verified ${formatVerified(verifiedAt, 'en')} · Can't re-check offline`)
    expect(notice.textContent).toMatch(/\d{2}:\d{2}/)
    // The notice lives in a polite status region.
    expect(screen.getByTestId('offline-region').tagName).toBe('OUTPUT')
    expect(screen.getByTestId('offline-region')).toHaveAttribute('aria-live', 'polite')
    // The last status stays, greyed and labelled as not current.
    expect(screen.getByTestId('verdict-stamp')).toHaveTextContent('Official alert active')
    expect(screen.getByTestId('verdict-stamp')).toHaveClass('grayscale')
    expect(screen.getByTestId('verdict-stamp')).not.toHaveClass('opacity-50')
    expect(screen.getAllByTestId('status-badge').some((b) => b.textContent?.includes("Can't re-check offline"))).toBe(true)
    expectCall112()
    expect(await axe(container)).toHaveNoViolations()

    // Back online: a 304 re-verifies, the overlay goes away.
    await tick()
    await waitFor(() => expect(screen.queryByTestId('offline-notice')).toBeNull())
    expect(screen.getByTestId('verdict-stamp')).not.toHaveClass('grayscale')
    expectCall112()
  })

  it('goes offline on the offline event and re-checks at once when back online', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(makeCard(), { etag: '"e1"' })))
    vi.stubGlobal('fetch', fetchMock)
    open()
    await screen.findByTestId('verdict-stamp')
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(await screen.findByTestId('offline-notice')).toBeInTheDocument()
    expectCall112()

    online.mockReturnValue(true)
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }))
    const calls = fetchMock.mock.calls.length
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => expect(fetchMock.mock.calls.length).toBe(calls + 1))
    await waitFor(() => expect(screen.queryByTestId('offline-notice')).toBeNull())
  })

  it('a response served from the service-worker cache is offline data, verified at x-fetched-at', async () => {
    const fetchedAt = Date.now() - 20 * 60_000
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(cachedResponse(makeCard(), fetchedAt))))
    open()
    const notice = await screen.findByTestId('offline-notice')
    expect(notice).toHaveTextContent(`Last verified ${formatVerified(fetchedAt, 'en')}`)
    expect(screen.getByTestId('verdict-stamp')).toHaveClass('grayscale')
    // A cached copy is not a network load: nothing new is saved as verified.
    expect(getSavedCard(ID)).toBeNull()
    expectCall112()
  })

  it('a service-worker copy older than the saved card never shows with the newer time', async () => {
    const cachedAt = Date.now() - 4 * 3_600_000
    const savedAt = Date.now() - 60 * 60_000
    // The SW holds the 10:00 ACTIVE copy; a page that bypassed the SW saved the 14:00 CANCELLED one.
    saveCard(ID, makeCard({ verdict: 'OFFICIAL_CANCELLED' }), savedAt)
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(cachedResponse(makeCard(), cachedAt))))
    open()
    const notice = await screen.findByTestId('offline-notice')
    expect(notice).toHaveTextContent(`Last verified ${formatVerified(savedAt, 'en')}`)
    expect(screen.getByTestId('verdict-stamp')).not.toHaveTextContent('Official alert active')
    expectCall112()
  })

  it('a service-worker copy past expire_at is treated as expired, not shown', async () => {
    const card = makeCard({ expire_at: new Date(Date.now() - 60_000).toISOString() })
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(cachedResponse(card, Date.now() - 3_600_000))))
    open()
    expect(await screen.findByText('This link has expired or does not exist.')).toBeInTheDocument()
    expect(screen.queryByTestId('verdict-stamp')).toBeNull()
    expectCall112()
  })

  it('when the first load fails, a saved card opens marked offline', async () => {
    const verifiedAt = Date.now() - 60 * 60_000
    saveCard(ID, makeCard(), verifiedAt)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    open()
    expect(await screen.findByTestId('verdict-stamp')).toHaveTextContent('Official alert active')
    expect(screen.getByTestId('offline-notice')).toHaveTextContent(formatVerified(verifiedAt, 'en'))
    expectCall112()
  })

  it('with no saved card a failed first load still shows the generic error and Call 112', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    open()
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.queryByTestId('verdict-stamp')).toBeNull()
    expectCall112()
  })

  it('a network load saves the card; a 404 forgets it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(makeCard(), { etag: '"e1"' }))
        .mockResolvedValueOnce(new Response('{}', { status: 404 })),
    )
    open()
    await screen.findByTestId('verdict-stamp')
    expect(getSavedCard(ID)?.card.id).toBe(ID)
    await tick()
    expect(await screen.findByText('This link has expired or does not exist.')).toBeInTheDocument()
    expect(getSavedCard(ID)).toBeNull()
    expectCall112()
  })
})

describe('contradiction reason and new hazard', () => {
  const renderBody = (card: CardView) =>
    render(
      <I18nProvider>
        <MemoryRouter>
          <CardBody card={card} changedAt={null} />
        </MemoryRouter>
      </I18nProvider>,
    )

  it('shows contradicts_active_alert first, in the urgent tone, once', () => {
    const card = makeCard()
    card.risk = { ...card.risk!, action: 'DO_NOT_FORWARD', tone: 'urgent', reasons: ['official_active', 'contradicts_active_alert'] }
    renderBody(card)
    const callout = screen.getByTestId('contradiction')
    expect(callout).toHaveTextContent('restrictions are lifted, but the official alert is still in force')
    expect(callout).toHaveClass('text-st-conflict')
    const section = callout.closest('section')!
    expect(section).toHaveAttribute('data-tone', 'urgent')
    expect(within(section).getAllByText(/restrictions are lifted/)).toHaveLength(1)
  })

  it('labels the EPIDEMIC hazard claim', () => {
    const card = makeCard({
      claim_fields: [{ field: 'hazard', claim: 'EPIDEMIC', status: 'VERIFIED', sources: [], reason: 'ok', evidence: {} }],
    })
    renderBody(card)
    expect(screen.getByText('Epidemic / disease outbreak')).toBeInTheDocument()
  })
})

describe('card ticket in the Live Bulletin look', () => {
  it('has a status stripe, the checks list from the official alert, and a ticking validity clock', () => {
    render(
      <I18nProvider>
        <MemoryRouter>
          <CardBody card={makeCard()} changedAt={null} />
        </MemoryRouter>
      </I18nProvider>,
    )
    const ticket = screen.getByTestId('card-ticket')
    expect(ticket).toHaveClass('ticket-mask', 'border-l-st-verified')
    const checks = within(screen.getByTestId('card-checks')).getAllByRole('listitem')
    expect(checks.map((li) => li.querySelector('b')?.textContent)).toEqual(['AUTHORITY', 'AREA', 'LATEST'])
    expect(checks[0]).toHaveTextContent('Punjab SDMA (demo sample)')
    expect(checks[2]).toHaveTextContent('v1')
    expect(screen.getByTestId('card-countdown')).toHaveTextContent(/\d\d:\d\d:\d\d/)
  })

  it('a card with no official match has no checks list', () => {
    render(
      <I18nProvider>
        <MemoryRouter>
          <CardBody card={makeCard({ verdict: 'NO_OFFICIAL_MATCH', official: null })} changedAt={null} />
        </MemoryRouter>
      </I18nProvider>,
    )
    expect(screen.getByTestId('card-ticket')).toHaveClass('border-l-st-unconfirmed')
    expect(screen.queryByTestId('card-checks')).toBeNull()
  })

  it('the mesh note never adds a request while the card loads and polls', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(makeCard(), { etag: '"e1"' })))
    vi.stubGlobal('fetch', fetchMock)
    open()
    await screen.findByTestId('verdict-stamp')
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContain('/api/app-config')
    expect(screen.queryByTestId('mesh-line')).toBeNull()
  })
})

describe('card page mesh note', () => {
  it('asks /api/app-config only once its spot is near the viewport, and shows the APK with its full hash', async () => {
    resetAppConfigCache()
    const SHA = 'a'.repeat(64)
    let notify: ((entries: { isIntersecting: boolean }[]) => void) | null = null
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
          notify = cb
        }
        observe() {}
        disconnect() {}
      },
    )
    const fetchMock = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(
        url === '/api/app-config'
          ? jsonResponse({ android_apk: { url: 'https://example.org/sarthi.apk', sha256: SHA } })
          : jsonResponse(makeCard(), { etag: '"e1"' }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    open()
    await screen.findByTestId('verdict-stamp')
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain('/api/app-config')
    act(() => notify?.([{ isIntersecting: true }]))
    const line = await screen.findByTestId('mesh-line')
    expect(within(line).getByTestId('mesh-download')).toHaveAttribute('href', 'https://example.org/sarthi.apk')
    expect(within(line).getByTestId('mesh-sha')).toHaveTextContent(`SHA-256: ${SHA}`)
    expect(line).toHaveTextContent('SARTHI-112 Mesh is built on an open-source BLE mesh messenger')
    resetAppConfigCache()
  })
})

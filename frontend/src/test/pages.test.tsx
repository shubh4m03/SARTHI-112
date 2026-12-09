import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import { StatusBadge } from '@/components/Status'
import { I18nProvider } from '@/lib/i18n'
import { POLL_MS } from '@/lib/useLiveCard'
import CardPage, { CardBody } from '@/pages/CardPage'
import Check from '@/pages/Check'
import Console from '@/pages/Console'
import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { cancelledCard, jsonResponse, makeCard } from './fixtures'
import { renderPage } from './render'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  sessionStorage.clear()
})

function expectCall112() {
  const call = screen.getByTestId('call-112')
  expect(call).toHaveAttribute('href', 'tel:112')
  expect(call).toBeVisible()
}

describe('Check page', () => {
  it('shows Call 112 and has no axe violations', async () => {
    const { container } = renderPage(<Check />, '/check', '/check')
    expectCall112()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('fills a sample and shows progress steps while checking', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    const user = userEvent.setup()
    renderPage(<Check />, '/check', '/check')
    await user.click(screen.getByRole('button', { name: 'Flood in Ludhiana' }))
    expect((screen.getByLabelText('Paste the forwarded message') as HTMLTextAreaElement).value).toContain('Ludhiana')
    await user.click(screen.getByRole('button', { name: 'Check this message' }))
    const steps = await screen.findByTestId('progress-steps')
    expect(steps).toHaveAttribute('aria-live', 'polite')
    expect(within(steps).getByText('Understanding the message')).toBeInTheDocument()
    expectCall112()
  })

  it('shows a generic error and keeps Call 112 on failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"detail":"boom internals"}', { status: 500 })))
    const user = userEvent.setup()
    renderPage(<Check />, '/check', '/check')
    await user.type(screen.getByLabelText('Paste the forwarded message'), 'flood in ludhiana')
    await user.click(screen.getByRole('button', { name: 'Check this message' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('call 112')
    expect(screen.queryByText(/boom internals/)).toBeNull()
    expectCall112()
  })
})

describe('Check page: dispatch form', () => {
  it('numbers the steps and a dropped text file fills the message box (nothing is uploaded)', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderPage(<Check />, '/check', '/check')
    const steps = screen.getByTestId('step-list')
    expect(within(steps).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['01Paste or upload', '02Review', '03Result'])
    expect(within(steps).getByText('Paste or upload').closest('li')).toHaveAttribute('aria-current', 'step')
    const file = new File(['Dam gates opened, leave Nangal now'], 'notice.txt', { type: 'text/plain' })
    await user.upload(screen.getByLabelText(/drop a photo of a printed notice/), file)
    expect(await screen.findByDisplayValue('Dam gates opened, leave Nangal now')).toBeInTheDocument()
    expect(screen.getByTestId('upload-note')).toHaveTextContent('The text from the file is in the box above')
    expect(within(steps).getByText('Review').closest('li')).toHaveAttribute('aria-current', 'step')
    expect(fetchMock).not.toHaveBeenCalled()
    expectCall112()
  })

  it('an error is an alert with an SVG glyph, never an emoji', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 500 })))
    const user = userEvent.setup()
    renderPage(<Check />, '/check', '/check')
    await user.type(screen.getByLabelText('Paste the forwarded message'), 'flood')
    await user.click(screen.getByRole('button', { name: 'Check this message' }))
    const alert = await screen.findByRole('alert')
    expect(alert.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    expect(alert.textContent).not.toMatch(/[☀-➿]/u)
  })
})

describe('Card ticket', () => {
  it('shows the verdict as a stamp, a mono ID, the validity countdown and footnoted evidence', async () => {
    const card = makeCard({ expire_at: new Date(Date.now() + 5 * 3_600_000).toISOString(), created_at: new Date().toISOString() })
    const { container } = render(
      <I18nProvider>
        <CardBody card={card} changedAt={null} />
      </I18nProvider>,
    )
    const ticket = screen.getByTestId('card-ticket')
    expect(ticket).toHaveAttribute('data-status', 'VERIFIED')
    expect(within(ticket).getByTestId('stamp')).toHaveTextContent('Official alert active')
    expect(within(ticket).getByText(card.id)).toBeInTheDocument()
    expect(screen.getByTestId('card-countdown')).toHaveTextContent(/Card valid for 4h 5\dm|Card valid for 5h 00m/)
    // The hazard claim cites the official bulletin; the note links back to it.
    const ref = container.querySelector('a[href="#note-claim-hazard"]')!
    expect(ref).toHaveTextContent('1')
    const note = container.querySelector('#note-claim-hazard')!
    expect(note).toHaveTextContent('Bulletin')
    expect(note).toHaveTextContent('Flood warning: Sutlej rising near Ludhiana')
    expect(note.querySelector('a[href="#ref-claim-hazard"]')).not.toBeNull()
    // A claim with no source has no citation.
    expect(container.querySelector('#note-claim-claimed_source')).toBeNull()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('a revocation stamps REVOKED with its own words and nothing animates on Call 112', () => {
    render(
      <I18nProvider>
        <CardBody card={cancelledCard()} changedAt={Date.now()} />
      </I18nProvider>,
    )
    expect(screen.getByTestId('card-ticket')).toHaveAttribute('data-status', 'REVOKED')
    const stamp = within(screen.getByTestId('verdict-stamp')).getByTestId('stamp')
    expect(stamp).toHaveAttribute('data-status', 'REVOKED')
    expect(stamp).not.toHaveAttribute('data-animated')
    expect(stamp).toHaveTextContent('Cancelled')
  })
})

describe('Card page', () => {
  it('renders the card with Call 112 and no axe violations', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(makeCard(), { etag: '"e1"' })))
    const { container } = renderPage(<CardPage />, '/c/abc123def456ghij', '/c/:id')
    expect(await screen.findByTestId('verdict-stamp')).toHaveTextContent('Official alert active')
    expect(screen.getByText('Demo sample of an official alert, not a live alert.')).toBeInTheDocument()
    expectCall112()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('404 shows link expired and keeps Call 112', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })))
    renderPage(<CardPage />, '/c/abc123def456ghij', '/c/:id')
    expect(await screen.findByText('This link has expired or does not exist.')).toBeInTheDocument()
    expectCall112()
  })

  it('polls: 304 keeps the card, then a CANCEL shows the stamp and banner', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(makeCard(), { etag: '"e1"' }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(jsonResponse(cancelledCard(), { etag: '"e2"' }))
    vi.stubGlobal('fetch', fetchMock)
    renderPage(<CardPage />, '/c/abc123def456ghij', '/c/:id')
    expect(await screen.findByTestId('verdict-stamp')).toHaveTextContent('Official alert active')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][1].headers).toEqual({ 'If-None-Match': '"e1"' })
    expect(screen.getByTestId('verdict-stamp')).toHaveTextContent('Official alert active')

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS)
    })
    await waitFor(() => expect(screen.getByTestId('verdict-stamp')).toHaveTextContent('Cancelled'))
    expect(screen.getByTestId('cancelled-overlay')).toBeInTheDocument()
    expect(screen.getByTestId('updated-banner')).toBeInTheDocument()
    expect(screen.getByText('“River receding.”')).toBeInTheDocument()
    expectCall112()
  })

  it('a second UPDATE with the same verdict is announced again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const base = makeCard()
    const update = (version: number) =>
      makeCard({ official: { ...base.official!, version, headline: `Flood warning v${version}` } })
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(makeCard(), { etag: '"e1"' }))
        .mockResolvedValueOnce(jsonResponse(update(2), { etag: '"e2"' }))
        .mockResolvedValueOnce(jsonResponse(update(3), { etag: '"e3"' })),
    )
    const { container } = renderPage(<CardPage />, '/c/abc123def456ghij', '/c/:id')
    await screen.findByTestId('verdict-stamp')
    const live = () => container.querySelector('.sr-only[aria-live="polite"]')?.textContent ?? ''
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS)
    })
    await waitFor(() => expect(live()).toContain('v2'))
    const first = live()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS)
    })
    await waitFor(() => expect(live()).toContain('v3'))
    expect(live()).not.toBe(first)
  })

  it('pauses polling while the tab is hidden', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(makeCard(), { etag: '"e1"' })))
    vi.stubGlobal('fetch', fetchMock)
    renderPage(<CardPage />, '/c/abc123def456ghij', '/c/:id')
    await screen.findByTestId('verdict-stamp')
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    const calls = fetchMock.mock.calls.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS * 3)
    })
    expect(fetchMock.mock.calls.length).toBe(calls)
    vis.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await waitFor(() => expect(fetchMock.mock.calls.length).toBe(calls + 1))
  })

  it('cancelled card body has no axe violations', async () => {
    const { container } = render(
      <I18nProvider>
        <CardBody card={cancelledCard()} changedAt={Date.now()} />
      </I18nProvider>,
    )
    expect(await axe(container)).toHaveNoViolations()
  })
})

describe('Status badges', () => {
  it.each([
    ['VERIFIED', 'Verified', 'check'],
    ['CORROBORATED', 'Corroborated', 'double'],
    ['USER_CONFIRMED', 'You confirmed', 'person'],
    ['UNCONFIRMED', 'Unconfirmed', 'question'],
    ['CONFLICT', 'Conflict', 'alert'],
    ['MISSING', 'Missing', 'dash'],
  ] as const)('%s has text and its own SVG glyph, not colour alone', (status, text, glyph) => {
    render(
      <I18nProvider>
        <StatusBadge status={status} />
      </I18nProvider>,
    )
    const badge = screen.getByTestId('status-badge')
    expect(badge).toHaveTextContent(text)
    // Live Bulletin: status glyphs are SVG stamps (no emoji); each status has its own shape.
    expect(badge).toHaveAttribute('data-glyph', glyph)
    expect(badge.querySelector('svg[aria-hidden="true"] path')).not.toBeNull()
  })
})

function renderConsole() {
  const router = createMemoryRouter([{ path: '/console', element: <Console /> }], { initialEntries: ['/console'] })
  return render(
    <I18nProvider>
      <RouterProvider router={router} />
    </I18nProvider>,
  )
}

describe('Console page', () => {
  it('renders only the authority sign-in and fetches nothing before whoami', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { container } = renderConsole()
    expect(screen.getByRole('heading', { name: 'Authority sign-in' })).toBeInTheDocument()
    expect(screen.getByLabelText('Console token')).toHaveAttribute('type', 'password')
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.queryByText(/Authority Desk/)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('rejects a wrong token after calling only whoami', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ detail: 'Unauthorized.' }, { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderConsole()
    await user.type(screen.getByLabelText('Console token'), 'bad')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Token not accepted.')).toBeInTheDocument()
    expect(fetchMock.mock.calls.map(([u]) => u)).toEqual(['/api/console/whoami'])
    expect(screen.queryByText(/Authority Desk/)).toBeNull()
  })

  it('signs in via whoami, keeps the token out of storage, lists chains and cancels', async () => {
    const chain = makeCard().official!
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(jsonResponse([chain]))
      .mockResolvedValueOnce(jsonResponse({ ...chain, state: 'CANCELLED' }))
      .mockResolvedValueOnce(jsonResponse([{ ...chain, state: 'CANCELLED', version: 2 }]))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    const { container } = renderConsole()
    await user.type(screen.getByLabelText('Console token'), 'tok')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(chain.headline)).toBeInTheDocument()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/console/whoami')
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer tok' })
    expect(sessionStorage.length).toBe(0)
    expect(Object.values({ ...localStorage })).not.toContain('tok')
    expect(screen.getByText('SARTHI-112 · Authority Desk (SIMULATED)')).toBeInTheDocument()
    expect(screen.getByText('SIMULATED AUTHORITY, demo only; production uses NDMA SACHET (CAP)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View public site ↗' })).toHaveAttribute('href', '/')
    expect(await axe(container)).toHaveNoViolations()

    await user.click(screen.getByRole('button', { name: 'Cancel this alert…' }))
    await user.click(screen.getByRole('button', { name: 'Confirm CANCEL' }))
    expect(await screen.findByText('Cancel issued for pb-flood-ludhiana.')).toBeInTheDocument()
    expect(fetchMock.mock.calls[2][0]).toBe('/api/console/chains/pb-flood-ludhiana/cancel')
    expect(await screen.findByText('CANCELLED')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(screen.getByRole('heading', { name: 'Authority sign-in' })).toBeInTheDocument()
  })

  it('signs out after 30 minutes idle', async () => {
    const chain = makeCard().official!
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(jsonResponse({ ok: true })).mockResolvedValue(jsonResponse([chain])))
    const user = userEvent.setup()
    renderConsole()
    await user.type(screen.getByLabelText('Console token'), 'tok')
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(chain.headline)).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(30 * 60 * 1000 + 1)
    })
    expect(screen.getByRole('heading', { name: 'Authority sign-in' })).toBeInTheDocument()
  })
})

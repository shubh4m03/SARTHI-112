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
    ['VERIFIED', 'Verified', '✓'],
    ['CORROBORATED', 'Corroborated', '◎'],
    ['USER_CONFIRMED', 'You confirmed', '👤'],
    ['UNCONFIRMED', 'Unconfirmed', '?'],
    ['CONFLICT', 'Conflict', '⚠'],
    ['MISSING', 'Missing', '—'],
  ] as const)('%s has text and symbol, not colour alone', (status, text, symbol) => {
    render(
      <I18nProvider>
        <StatusBadge status={status} />
      </I18nProvider>,
    )
    const badge = screen.getByTestId('status-badge')
    expect(badge).toHaveTextContent(text)
    expect(badge).toHaveTextContent(symbol)
  })
})

describe('Console page', () => {
  it('shows Call 112, token field and no axe violations', async () => {
    const { container } = renderPage(<Console />, '/console', '/console')
    expectCall112()
    expect(screen.getByLabelText('Console token')).toHaveAttribute('type', 'password')
    expect(await axe(container)).toHaveNoViolations()
  })

  it('lists chains and issues a cancel with confirm step', async () => {
    const chain = makeCard().official!
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([chain]))
      .mockResolvedValueOnce(jsonResponse({ ...chain, state: 'CANCELLED' }))
      .mockResolvedValueOnce(jsonResponse([{ ...chain, state: 'CANCELLED', version: 2 }]))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    const { container } = renderPage(<Console />, '/console', '/console')
    await user.type(screen.getByLabelText('Console token'), 'tok')
    await user.click(screen.getByRole('button', { name: 'Open console' }))
    expect(await screen.findByText(chain.headline)).toBeInTheDocument()
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer tok' })
    expect(sessionStorage.getItem('consoleToken')).toBe('tok')
    expect(await axe(container)).toHaveNoViolations()

    await user.click(screen.getByRole('button', { name: 'Cancel this alert…' }))
    await user.click(screen.getByRole('button', { name: 'Confirm CANCEL' }))
    expect(await screen.findByText('Cancel issued for pb-flood-ludhiana.')).toBeInTheDocument()
    expect(fetchMock.mock.calls[1][0]).toBe('/api/console/chains/pb-flood-ludhiana/cancel')
    expect(await screen.findByText('CANCELLED')).toBeInTheDocument()
  })
})

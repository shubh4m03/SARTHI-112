import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import type { CardView, DemoView } from '@/lib/api'
import { DEMO_POLL_MS } from '@/lib/useDemoSession'
import Demo from '@/pages/Demo'
import { jsonResponse, makeCard } from './fixtures'
import { renderPage } from './render'

const SID = 'demo-abcdefgh'
const ACTION = 'act-card-00000001'
const FORWARD = 'fwd-card-00000001'
const STARTED = Date.parse('2026-12-10T00:00:00Z')
const ALERT = 'SIMULATED: Zone A residents move to Relief Centre A'
const UPDATE = 'SIMULATED: Relief Centre A flooded, move to Relief Centre B'

/** The simulated server: `t` is the server's seconds since the session started. */
let t = 0

function demoBody(): DemoView {
  const steps = [0, 12, 24]
  const current = steps.filter((s) => s <= t).length - 1
  return {
    session_id: SID,
    started_at: new Date(STARTED).toISOString(),
    now: new Date(STARTED + t * 1000).toISOString(),
    timeline: steps.map((at_s, i) => ({
      at_s,
      label: ['ALERT: go to Relief Centre A', 'UPDATE: Centre A flooded, go to Centre B', 'Unverified "all clear"'][i],
      state: i < current || (t >= 30 && i === current) ? 'done' : i === current ? 'current' : 'upcoming',
    })),
    action_card_id: ACTION,
    forward_card_id: t >= 24 ? FORWARD : null,
  }
}

function actionCard(): CardView {
  const base = makeCard({ id: ACTION })
  const o = base.official!
  const history = [{ ...o.history[0], headline: ALERT }]
  if (t < 12) return makeCard({ id: ACTION, official: { ...o, headline: ALERT, history, sender: 'Demo DDMA (simulated)' } })
  return makeCard({
    id: ACTION,
    verdict: 'OFFICIAL_UPDATED',
    official: {
      ...o,
      state: 'UPDATED',
      version: 2,
      headline: UPDATE,
      sender: 'Demo DDMA (simulated)',
      history: [...history, { ...o.history[0], msg_type: 'Update', identifier: 'u', headline: UPDATE }],
    },
  })
}

function forwardCard(): CardView {
  const base = makeCard({ id: FORWARD })
  return makeCard({
    id: FORWARD,
    verdict: 'OFFICIAL_UPDATED',
    risk: { ...base.risk!, action: 'DO_NOT_FORWARD', tone: 'urgent', share_ok: false, reasons: ['official_updated', 'contradicts_active_alert', 'call_112_if_danger'] },
    claim_fields: [
      { field: 'direction', claim: 'all clear', status: 'UNCONFIRMED', sources: ['text', 'registry'], reason: 'x', evidence: {} },
      { field: 'claimed_instruction', claim: 'return home to Zone A', status: 'UNCONFIRMED', sources: ['text'], reason: 'x', evidence: {} },
    ],
  })
}

function server() {
  return vi.fn((url: string) => {
    if (url === '/api/demo/start') return Promise.resolve(jsonResponse({ session_id: SID }, { status: 201 }))
    if (url === `/api/demo/${SID}`) return Promise.resolve(jsonResponse(demoBody()))
    if (url === `/api/cards/${ACTION}`) return Promise.resolve(jsonResponse(actionCard()))
    if (url === `/api/cards/${FORWARD}`) return Promise.resolve(jsonResponse(forwardCard()))
    return Promise.resolve(new Response('{}', { status: 404 }))
  })
}

async function poll(seconds: number) {
  t = seconds
  await act(async () => {
    await vi.advanceTimersByTimeAsync(DEMO_POLL_MS)
  })
}

async function startDemo() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  await user.click(screen.getByTestId('demo-start'))
  await screen.findByTestId('demo-action-stamp')
}

beforeEach(() => {
  t = 0
  vi.useFakeTimers({ shouldAdvanceTime: true })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('/demo self-running revocation demo', () => {
  it('starts on request, marked simulated, with Call 112 and no axe violations', async () => {
    const fetchMock = server()
    vi.stubGlobal('fetch', fetchMock)
    const { container } = renderPage(<Demo />, '/demo', '/demo')
    expect(screen.getByRole('heading', { level: 1, name: 'Watch an instruction get revoked' })).toBeInTheDocument()
    expect(screen.getByTestId('demo-simulated')).toHaveTextContent(/Simulated authority/)
    expect(screen.getByTestId('call-112')).toHaveAttribute('href', 'tel:112')
    expect(fetchMock).not.toHaveBeenCalled() // nothing runs until Start
    await startDemo()
    expect(fetchMock.mock.calls[0][0]).toBe('/api/demo/start')
    const steps = within(screen.getByTestId('demo-timeline')).getAllByRole('listitem')
    expect(steps.map((s) => s.dataset.state)).toEqual(['current', 'upcoming', 'upcoming'])
    expect(steps[0]).toHaveAttribute('aria-current', 'step')
    expect(steps.map((s) => s.textContent?.slice(2, 5))).toEqual(['00s', '12s', '24s'])
    expect(screen.getByTestId('demo-action-stamp')).toHaveAttribute('data-status', 'VERIFIED')
    expect(screen.getByTestId('demo-polite')).toHaveTextContent(/verified/i)
    expect(screen.queryByTestId('demo-forward-stamp')).toBeNull()
    vi.useRealTimers()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('goes VERIFIED -> SUPERSEDED -> forward CONFLICT with the strongest warning', async () => {
    vi.stubGlobal('fetch', server())
    renderPage(<Demo />, '/demo', '/demo')
    await startDemo()
    await poll(12)
    await waitFor(() => expect(screen.getByTestId('demo-action-stamp')).toHaveAttribute('data-status', 'SUPERSEDED'))
    expect(screen.getByRole('heading', { level: 2, name: `Replaced by: ${UPDATE}` })).toBeInTheDocument()
    expect(screen.getByText(ALERT)).toHaveClass('line-through')
    expect(screen.getByTestId('demo-polite')).toHaveTextContent(/superseded/i)
    expect(screen.getByTestId('demo-assertive')).toHaveTextContent('')

    await poll(24)
    const fwd = await screen.findByTestId('demo-forward-stamp')
    expect(fwd).toHaveAttribute('data-status', 'CONFLICT')
    expect(screen.getByTestId('demo-contradiction')).toHaveTextContent(/still in force/)
    expect(screen.getByTestId('demo-assertive')).toHaveTextContent(/Conflict/)
    expect(screen.getByTestId('demo-assertive')).toHaveAttribute('aria-live', 'assertive')
    const steps = within(screen.getByTestId('demo-timeline')).getAllByRole('listitem')
    expect(steps.map((s) => s.dataset.state)).toEqual(['done', 'done', 'current'])
    // Call 112 stays on the page with the conflicting forward.
    const forwardTicket = screen.getAllByTestId('card-ticket')[1]
    expect(within(forwardTicket).getByRole('link', { name: /112/ })).toHaveAttribute('href', 'tel:112')
  })

  it('pauses polling while hidden and stops after t+30 s with a final fetch', async () => {
    const fetchMock = server()
    vi.stubGlobal('fetch', fetchMock)
    renderPage(<Demo />, '/demo', '/demo')
    await startDemo()
    const vis = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    const hidden = fetchMock.mock.calls.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEMO_POLL_MS * 4)
    })
    expect(fetchMock.mock.calls.length).toBe(hidden)
    vis.mockReturnValue('visible')
    t = 31
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(await screen.findByTestId('demo-again')).toHaveTextContent('Run again')
    const final = fetchMock.mock.calls.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEMO_POLL_MS * 5)
    })
    expect(fetchMock.mock.calls.length).toBe(final)
  })

  it('links the card for a second phone (link and QR)', async () => {
    vi.stubGlobal('fetch', server())
    renderPage(<Demo />, '/demo', '/demo')
    await startDemo()
    expect(screen.getByTestId('demo-card-link')).toHaveAttribute('href', `/c/${ACTION}`)
    const ticket = screen.getByTestId('card-ticket')
    await waitFor(() => expect(ticket.querySelector('svg[width="88"]')).not.toBeNull())
  })

  it('shows an error when the demo cannot start', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 429 })))
    renderPage(<Demo />, '/demo', '/demo')
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.click(screen.getByTestId('demo-start'))
    expect(await screen.findByRole('alert')).toHaveTextContent(/call 112/i)
  })
})

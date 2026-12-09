import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { axe } from 'vitest-axe'
import { resetAppConfigCache } from '@/components/bulletin/useAppConfig'
import { Moderation } from '@/components/console/Moderation'
import { ShareToBulletin } from '@/components/witness/ShareToBulletin'
import { SEED_LEAD } from '@/data/seedHeadlines'
import type { HeadlinesResponse, HeadlineView, ModerationItem } from '@/lib/api'
import { I18nProvider } from '@/lib/i18n'
import { useHeadlines } from '@/lib/useHeadlines'
import Home from '@/pages/Home'
import { renderPage } from './render'

const EMPTY = 'No active verified alerts in the bulletin right now. No alert does not mean safe. If you see danger, call 112.'

function H(over: Partial<HeadlineView> = {}): HeadlineView {
  return {
    id: 'h1',
    kind: 'OFFICIAL',
    title: 'Zone A: move to Relief Centre B',
    summary: 'Relief Centre A is flooded.',
    locality_text: 'Zone A',
    incident_type: null,
    priority: 'HIGH',
    status: 'VERIFIED',
    replaced_by: null,
    linked_card_id: null,
    approved_at: '2026-12-10T05:00:00Z',
    expires_at: '2026-12-10T17:00:00Z',
    authority_label: 'Demo DDMA (SIMULATED)',
    simulated: true,
    resolved_by_reporter: false,
    ...over,
  }
}

type Reply = { status: number; body?: unknown; etag?: string }
type Handler = (url: string, init: RequestInit | undefined) => Reply | Promise<Reply>

function stubFetch(handler: Handler) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/app-config') return { ok: true, status: 200, headers: new Headers(), json: async () => ({ android_apk: null }) }
    const r = await handler(url, init)
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      headers: new Headers(r.etag ? { ETag: r.etag } : {}),
      json: async () => r.body,
    }
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const headlineCalls = (m: ReturnType<typeof stubFetch>) => m.mock.calls.filter(([u]) => u === '/api/headlines')

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
}

beforeEach(() => resetAppConfigCache())
afterEach(() => {
  vi.unstubAllGlobals()
  setHidden(false)
  resetAppConfigCache()
})

describe('Home live bulletin', () => {
  const DATA: HeadlinesResponse = {
    edition: 7,
    items: [
      H({ id: 'lead', linked_card_id: 'card-1' }),
      H({
        id: 'comm',
        kind: 'COMMUNITY',
        title: 'Road crash reported near LPU main gate',
        authority_label: 'Example · simulated',
        priority: 'MEDIUM',
      }),
      H({ id: 'old', title: 'Move to Relief Centre A', status: 'SUPERSEDED', replaced_by: { title: 'Move to Relief Centre B' } }),
    ],
    earlier: [H({ id: 'exp', title: 'Heavy rain warning', status: 'EXPIRED' })],
  }

  it('renders API items, the edition, kind and authority labels, earlier today and Open card', async () => {
    stubFetch(() => ({ status: 200, body: DATA, etag: 'W/"1"' }))
    const { container } = renderPage(<Home />)
    const lead = await screen.findByTestId('lead-story')
    await waitFor(() => expect(lead).toHaveTextContent('Zone A: move to Relief Centre B'))
    expect(lead).toHaveTextContent('OFFICIAL')
    expect(lead).toHaveTextContent('Demo DDMA (SIMULATED)')
    expect(within(lead).getByRole('link', { name: /Open card/ })).toHaveAttribute('href', '/c/card-1')
    const stories = screen.getAllByTestId('story')
    expect(stories).toHaveLength(2)
    expect(stories[0]).toHaveTextContent('COMMUNITY · VERIFIED BY AUTHORITY')
    expect(stories[1]).toHaveTextContent('Replaced by Move to Relief Centre B')
    expect(within(screen.getByTestId('earlier-today')).getByText('Heavy rain warning')).toBeInTheDocument()
    expect(screen.getByTestId('masthead-block')).toHaveTextContent('0007')
    expect(screen.getByTestId('ticker')).toHaveTextContent('Zone A: move to Relief Centre B')
    expect(await axe(container)).toHaveNoViolations()
  })

  it('shows the exact empty state when the API returns no items', async () => {
    stubFetch(() => ({ status: 200, body: { edition: 0, items: [], earlier: [] } }))
    renderPage(<Home />)
    expect(await screen.findByTestId('bulletin-empty')).toHaveTextContent(EMPTY)
  })

  it('falls back to the simulated seed when the API fails before any data', async () => {
    const m = stubFetch(() => {
      throw new TypeError('offline')
    })
    renderPage(<Home />)
    await waitFor(() => expect(headlineCalls(m).length).toBeGreaterThan(0))
    expect(within(screen.getByTestId('lead-story')).getByRole('heading', { level: 2 })).toHaveTextContent(SEED_LEAD.headline)
  })

  it('renders hostile titles as plain text', async () => {
    const evil = '<img src=x onerror="alert(1)">Flood'
    stubFetch(() => ({ status: 200, body: { edition: 1, items: [H({ title: evil })], earlier: [] } }))
    const { container } = renderPage(<Home />)
    await waitFor(() => expect(screen.getByTestId('lead-story')).toHaveTextContent(evil))
    expect(container.querySelector('img[src="x"]')).toBeNull()
  })

  it('toasts when a seen VERIFIED item turns SUPERSEDED, but not on first load', async () => {
    let body: HeadlinesResponse = { edition: 1, items: [H()], earlier: [] }
    const m = stubFetch(() => ({ status: 200, body }))
    renderPage(<Home />)
    await waitFor(() => expect(screen.getByTestId('lead-story')).toHaveTextContent('Zone A: move to Relief Centre B'))
    expect(screen.queryByTestId('status-toast')).toBeNull()
    body = {
      edition: 2,
      items: [H({ id: 'new', title: 'Move to Relief Centre C' }), H({ status: 'SUPERSEDED', replaced_by: { title: 'Move to Relief Centre C' } })],
      earlier: [],
    }
    const before = headlineCalls(m).length
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => expect(headlineCalls(m).length).toBeGreaterThan(before))
    const toast = await screen.findByTestId('status-toast')
    expect(toast).toHaveTextContent(/STATUS CHANGED · \d{2}:\d{2}/)
    expect(toast).toHaveTextContent('was replaced by "Move to Relief Centre C"')
    expect(screen.getByTestId('headlines-announcer')).toHaveTextContent('1 new verified headline')
    fireEvent.click(within(toast).getByRole('button', { name: 'Dismiss status change' }))
    expect(screen.queryByTestId('status-toast')).toBeNull()
  })
})

describe('useHeadlines', () => {
  it('keeps data on 304 and sends If-None-Match', async () => {
    let n = 0
    const m = stubFetch(() => (n++ === 0 ? { status: 200, body: { edition: 3, items: [H()], earlier: [] }, etag: 'W/"a"' } : { status: 304 }))
    const { result } = renderHook(() => useHeadlines(30))
    await waitFor(() => expect(result.current.data?.edition).toBe(3))
    await waitFor(() => expect(headlineCalls(m).length).toBeGreaterThan(2))
    expect(result.current.data?.items[0].id).toBe('h1')
    const init = headlineCalls(m)[1][1] as RequestInit
    expect(init.headers).toEqual({ 'If-None-Match': 'W/"a"' })
  })

  it('keeps the last good data on network errors', async () => {
    let n = 0
    stubFetch(() => {
      if (n++ === 0) return { status: 200, body: { edition: 3, items: [H()], earlier: [] } }
      throw new TypeError('offline')
    })
    const { result } = renderHook(() => useHeadlines(30))
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.data?.edition).toBe(3)
  })

  it('pauses polling while the document is hidden', async () => {
    const m = stubFetch(() => ({ status: 200, body: { edition: 1, items: [], earlier: [] } }))
    const { result } = renderHook(() => useHeadlines(20))
    await waitFor(() => expect(result.current.data).not.toBeNull())
    setHidden(true)
    const count = headlineCalls(m).length
    await new Promise((r) => setTimeout(r, 120))
    expect(headlineCalls(m).length).toBe(count)
    setHidden(false)
    await waitFor(() => expect(headlineCalls(m).length).toBeGreaterThan(count))
  })
})

describe('ShareToBulletin (witness result)', () => {
  it('is off by default and submits the card for review only when ticked', async () => {
    const m = stubFetch(() => ({ status: 202, body: { id: 'x', moderation: 'PENDING' } }))
    render(<ShareToBulletin token="t" cardId="card-9" />)
    const box = screen.getByRole('checkbox', {
      name: 'Share an anonymised summary to the public bulletin after review by the authority.',
    })
    expect(box).not.toBeChecked()
    expect(screen.queryByRole('button', { name: 'Send for review' })).toBeNull()
    fireEvent.click(box)
    fireEvent.click(screen.getByRole('button', { name: 'Send for review' }))
    expect(await screen.findByText('Sent for review. It appears only if the authority approves it.')).toBeInTheDocument()
    const call = m.mock.calls.find(([u]) => u === '/api/headlines/submit')!
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ card_id: 'card-9' })
  })

  it('creates the card first when none exists, and reports 429', async () => {
    const m = stubFetch((url) => (url === '/api/witness/share' ? { status: 200, body: { card_id: 'new-card' } } : { status: 429 }))
    const created = vi.fn()
    render(<ShareToBulletin token="t" cardId={null} onCardCreated={created} />)
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Send for review' }))
    expect(await screen.findByText('Too many submissions, try again later')).toBeInTheDocument()
    expect(created).toHaveBeenCalledWith('new-card')
    expect(m.mock.calls.some(([u]) => u === '/api/headlines/submit')).toBe(true)
  })

  it('reports an already-submitted card (409)', async () => {
    stubFetch(() => ({ status: 409 }))
    render(<ShareToBulletin token="t" cardId="c" />)
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Send for review' }))
    expect(await screen.findByText('This report was already sent for review.')).toBeInTheDocument()
  })
})

describe('Console moderation', () => {
  const PENDING: ModerationItem = {
    ...H({ id: 'p1', kind: 'COMMUNITY', title: 'Road crash reported near LPU main gate', incident_type: 'ROAD_CRASH' }),
    moderation: 'PENDING',
    moderation_note: null,
    submitted_at: '2026-12-10T05:00:00Z',
    draft_checks: [
      { field: 'incident_type', status: 'VERIFIED' },
      { field: 'injured', status: 'UNCONFIRMED' },
    ],
  }

  function renderModeration() {
    const m = stubFetch((url) => {
      if (url.startsWith('/api/console/headlines?')) return { status: 200, body: { items: [PENDING] } }
      if (url.endsWith('/approve')) return { status: 200, body: H({ id: 'p1' }) }
      if (url.endsWith('/reject')) return { status: 204 }
      return { status: 200, body: H({ id: 'o1' }) }
    })
    const onStatus = vi.fn()
    const view = render(
      <I18nProvider>
        <Moderation token="tok" chains={[]} onStatus={onStatus} />
      </I18nProvider>,
    )
    return { m, onStatus, view }
  }

  it('lists pending drafts with checks and approves with the chosen expiry', async () => {
    const { m, onStatus, view } = renderModeration()
    const card = await screen.findByTestId('pending-headline')
    expect(card).toHaveTextContent('ROAD_CRASH')
    expect(within(card).getByRole('list', { name: 'Draft checks' })).toHaveTextContent('injured')
    expect(view.container).toHaveTextContent('Demo DDMA (SIMULATED)')
    fireEvent.change(within(card).getByLabelText('Expires after'), { target: { value: '360' } })
    fireEvent.click(within(card).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith('Headline approved and published.'))
    const call = m.mock.calls.find(([u]) => u === '/api/console/headlines/p1/approve')!
    const init = call[1] as RequestInit
    expect(JSON.parse(String(init.body))).toEqual({ expires_in_min: 360 })
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
    expect(await axe(view.container)).toHaveNoViolations()
  })

  it('requires a note to reject, then sends it', async () => {
    const { m, onStatus } = renderModeration()
    const card = await screen.findByTestId('pending-headline')
    fireEvent.click(within(card).getByRole('button', { name: 'Reject…' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Confirm reject' }))
    expect(within(card).getByRole('alert')).toHaveTextContent('A note is required to reject.')
    fireEvent.change(within(card).getByLabelText('Reason for rejecting (required)'), { target: { value: 'Duplicate report' } })
    fireEvent.click(within(card).getByRole('button', { name: 'Confirm reject' }))
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith('Draft rejected.'))
    const call = m.mock.calls.find(([u]) => u === '/api/console/headlines/p1/reject')!
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ note: 'Duplicate report' })
  })

  it('posts an official headline', async () => {
    const { m, onStatus } = renderModeration()
    await screen.findByTestId('pending-headline')
    fireEvent.change(screen.getByLabelText('Title (max 120)'), { target: { value: 'Shelter open at School 4' } })
    fireEvent.change(screen.getByLabelText('Locality (max 80)'), { target: { value: 'Zone B' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publish headline' }))
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith('Official headline published.'))
    const call = m.mock.calls.find(([u, i]) => u === '/api/console/headlines' && (i as RequestInit)?.method === 'POST')!
    expect(JSON.parse(String((call[1] as RequestInit).body))).toMatchObject({
      title: 'Shelter open at School 4',
      locality_text: 'Zone B',
      priority: 'HIGH',
      expires_in_min: 120,
      linked_chain_id: null,
    })
  })
})

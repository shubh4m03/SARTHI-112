import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import data from '../../../backend/app/data/firstaid.json'
import type { AnalyzeResponse } from '@/lib/api'
import { addDraft, listDrafts, memoryStore, setQueueStore } from '@/lib/queue'
import Witness from '@/pages/Witness'
import { jsonResponse } from './fixtures'
import { renderPage } from './render'

let online = true
beforeAll(() => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online })
})
afterAll(() => {
  delete (navigator as { onLine?: boolean }).onLine
})
beforeEach(() => {
  online = true
  setQueueStore(memoryStore())
})
afterEach(() => vi.unstubAllGlobals())

const FIRE_TEXT = 'Dukaan mein aag lagi hai, upar log fase hain'

function analyzeResponse(): AnalyzeResponse {
  return {
    extraction: {},
    image_analysis: null,
    analysis_token: 'tok1',
    card: {
      incident_type: 'FIRE',
      priority: 'CRITICAL',
      fields: [],
      operator_script: { en: 'Emergency: fire.', hi: 'आपातकाल: आग।', pa: 'ਐਮਰਜੈਂਸੀ: ਅੱਗ।' },
      first_aid: {
        id: 'FIRE',
        attribution: { en: 'Attribution.', hi: 'स्रोत।', pa: 'ਸਰੋਤ।' },
        steps: { en: ['Get out.'], hi: ['बाहर निकलें।'], pa: ['ਬਾਹਰ ਨਿਕਲੋ।'] },
      },
      clarifying_question: null,
      location: null,
      warnings: [],
      generated_at: '2026-12-09T10:00:00Z',
      ai: null,
      call_112: 'tel:112',
    },
  }
}

async function report(text = FIRE_TEXT) {
  const user = userEvent.setup()
  const utils = renderPage(<Witness />, '/witness', '/witness')
  await user.type(screen.getByLabelText('Check what we heard'), text)
  await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))
  return { user, ...utils }
}

function expectOfflineGuidance() {
  expect(screen.getByRole('heading', { level: 1, name: 'Offline basic guidance. Not verified.' })).toHaveFocus()
  expect(screen.getByTestId('offline-type')).toHaveTextContent('Fire')
  const steps = within(screen.getByTestId('offline-first-aid')).getAllByRole('listitem')
  expect(steps.map((s) => s.textContent)).toEqual(data.cards.FIRE.en)
  expect(screen.getByText(data.attribution.en)).toBeInTheDocument()
  const calls = screen.getAllByTestId('call-112')
  expect(calls.length).toBeGreaterThan(1) // header + primary action on the page
  for (const c of calls) expect(c).toHaveAttribute('href', 'tel:112')
  // No verification ticks, no priority, no operator script.
  expect(screen.queryByTestId('status-badge')).toBeNull()
  expect(screen.queryByTestId('priority-chip')).toBeNull()
  expect(screen.queryByTestId('operator-script')).toBeNull()
  expect(screen.queryByText(/^Verified/)).toBeNull()
}

describe('Witness offline fallback', () => {
  it('fetch rejecting shows curated offline guidance; no axe violations', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const { container } = await report()
    await screen.findByText('Offline basic guidance. Not verified.')
    expectOfflineGuidance()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('navigator.onLine=false skips the network entirely', async () => {
    online = false
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await report()
    await screen.findByText('Offline basic guidance. Not verified.')
    expectOfflineGuidance()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('a 5xx also falls back, without showing server text', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"detail":"stack trace"}', { status: 503 })))
    await report()
    await screen.findByText('Offline basic guidance. Not verified.')
    expect(screen.queryByText(/stack trace/)).toBeNull()
  })

  it('a 4xx validation error keeps the normal error message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 422 })))
    await report()
    expect(await screen.findByRole('alert')).toHaveTextContent('Please check the text')
    expect(screen.queryByText('Offline basic guidance. Not verified.')).toBeNull()
  })

  it('SMS summary is built only from the user’s words, next to Call 112', async () => {
    online = false
    await report()
    const sms = await screen.findByRole('link', { name: /SMS 112/ })
    const body = decodeURIComponent(sms.getAttribute('href')!.split('body=')[1])
    // Nothing was checked: the SMS says so and never presents the keyword guess as a fact.
    expect(body).toContain('[SARTHI-112] NOT VERIFIED.')
    expect(body).not.toContain('Fire')
    expect(body).toContain(FIRE_TEXT)
    expect(body).not.toContain('GPS')
    expect(screen.getByRole('link', { name: /add/i })).toHaveAttribute('href', '/offline#contacts')
  })
})

describe('Witness report queue', () => {
  it('saves offline, lists the draft, and sends it on the online event', async () => {
    online = false
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(analyzeResponse()))
    vi.stubGlobal('fetch', fetchMock)
    const { user } = await report()
    await user.click(await screen.findByRole('button', { name: 'Save and send when back online' }))
    expect(await screen.findByText(/Saved on this phone/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Start a new report' }))
    const list = await screen.findByTestId('draft-list')
    expect(within(list).getByText(/aag lagi hai/)).toBeInTheDocument()
    expect(within(list).getByRole('button', { name: 'Delete draft' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()

    online = true
    window.dispatchEvent(new Event('online'))
    // The result never replaces the form on its own: a polite notice offers it.
    expect(await screen.findByTestId('queue-note')).toHaveTextContent('A saved report was analysed')
    expect(screen.getByRole('heading', { name: 'Report an emergency' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'View result' }))
    await screen.findByRole('heading', { name: 'Your incident card' })
    expect(screen.getByTestId('draft-times')).toHaveTextContent(/Captured at \d\d:\d\d · Analyzed at \d\d:\d\d/)
    expect((fetchMock.mock.calls[0][1].body as FormData).get('text')).toBe(FIRE_TEXT)
    expect(await listDrafts()).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Start a new report' }))
    expect(await screen.findByRole('heading', { name: 'Report an emergency' })).toBeInTheDocument()
    expect(screen.queryByTestId('draft-list')).toBeNull()
  })

  it('flushes on page open and passes the original capture time', async () => {
    await addDraft({ text: 'flood in gali', gps: null, lang: 'en' }, new Date('2026-12-09T09:30:00Z'))
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(analyzeResponse()))
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    await user.click(await screen.findByRole('button', { name: 'View result' }))
    await screen.findByRole('heading', { name: 'Your incident card' })
    expect((fetchMock.mock.calls[0][1].body as FormData).get('captured_at')).toBe('2026-12-09T09:30:00.000Z')
  })

  it('a typed report is never replaced when a queued draft finishes', async () => {
    await addDraft({ text: 'flood in gali', gps: null, lang: 'en' }, new Date('2026-12-09T09:30:00Z'))
    let release!: (r: Response) => void
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise<Response>((r) => (release = r))))
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    const box = screen.getByLabelText('Check what we heard')
    await user.type(box, 'new report')
    release(jsonResponse(analyzeResponse()))
    expect(await screen.findByRole('button', { name: 'View result' })).toBeInTheDocument()
    expect(box).toHaveFocus()
    expect(box).toHaveValue('new report')
  })

  it('an AI-busy reply keeps the queued draft for later', async () => {
    await addDraft({ text: 'flood in gali', gps: null, lang: 'en' })
    const busy = analyzeResponse()
    busy.card.ai = { source: 'unavailable', model: null, prompt_version: 'v', busy: true }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(busy)))
    renderPage(<Witness />, '/witness', '/witness')
    expect(await screen.findByTestId('queue-note')).toHaveTextContent('AI check busy')
    expect(await listDrafts()).toHaveLength(1)
    expect(screen.getByTestId('draft-list')).toBeInTheDocument()
  })

  it('deleting a draft moves focus to the next Delete button, then the report box, and announces it', async () => {
    await addDraft({ text: 'first', gps: null, lang: 'en' }, new Date('2026-12-09T09:30:00Z'))
    await addDraft({ text: 'second', gps: null, lang: 'en' }, new Date('2026-12-09T09:31:00Z'))
    online = false // nothing is sent
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    const list = await screen.findByTestId('draft-list')
    const [first, second] = within(list).getAllByRole('button', { name: 'Delete draft' })
    await user.click(first)
    await waitFor(() => expect(second).toHaveFocus())
    expect(screen.getByTestId('queue-note')).toHaveTextContent('Draft deleted.')
    await user.click(second)
    await waitFor(() => expect(screen.getByLabelText('Check what we heard')).toHaveFocus())
  })

  it('keeps the draft when sending fails, and deletes it on request', async () => {
    await addDraft({ text: 'flood in gali', gps: null, lang: 'en' })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    const list = await screen.findByTestId('draft-list')
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(await listDrafts()).toHaveLength(1)
    await user.click(within(list).getByRole('button', { name: 'Delete draft' }))
    await waitFor(() => expect(screen.queryByTestId('draft-list')).toBeNull())
    expect(await listDrafts()).toEqual([])
  })
})

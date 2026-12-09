// Zero-cost mode: sample ids, AI-busy fail-closed guidance, AI provenance, privacy notice, poll rate.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { axe } from 'vitest-axe'
import data from '../../../backend/app/data/firstaid.json'
import { CharCounter } from '@/components/CharCounter'
import { Layout } from '@/components/Layout'
import type { AiMeta, AnalyzeResponse, CardView } from '@/lib/api'
import { I18nProvider } from '@/lib/i18n'
import { memoryStore, setQueueStore } from '@/lib/queue'
import { POLL_MS } from '@/lib/useLiveCard'
import CardPage, { CardBody } from '@/pages/CardPage'
import Check from '@/pages/Check'
import Witness from '@/pages/Witness'
import { jsonResponse, makeCard } from './fixtures'
import { renderPage } from './render'

const BUSY: AiMeta = { source: 'unavailable', model: null, prompt_version: 'check-v1', busy: true }
const LIVE: AiMeta = { source: 'live', model: 'test-model', prompt_version: 'check-v1', busy: false }
const CACHED: AiMeta = { ...LIVE, source: 'cache' }
const SAMPLE: AiMeta = { source: 'sample', model: null, prompt_version: 'check-v1', busy: false }
const BUSY_TEXT = 'AI check busy, showing offline basic guidance'
const PRIVACY = /Don't include sensitive personal information\. This demo uses Google's free Gemini tier/

beforeEach(() => setQueueStore(memoryStore()))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function expectCall112(min = 1) {
  const calls = screen.getAllByTestId('call-112')
  expect(calls.length).toBeGreaterThanOrEqual(min)
  for (const c of calls) {
    expect(c).toHaveAttribute('href', 'tel:112')
    expect(c).toBeVisible()
    expect(c).not.toHaveAttribute('aria-disabled')
  }
}

const pending = () => vi.fn((..._args: unknown[]) => new Promise<Response>(() => {}))
const jsonBody = (m: ReturnType<typeof pending>) => JSON.parse(String((m.mock.calls[0][1] as RequestInit).body))
const formBody = (m: ReturnType<typeof pending>) => (m.mock.calls[0][1] as RequestInit).body as FormData

function body(card: CardView) {
  return (
    <I18nProvider>
      <CardBody card={card} changedAt={null} />
    </I18nProvider>
  )
}

describe('Check samples send sample_id', () => {
  it('an untouched sample sends its id', async () => {
    const fetchMock = pending()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderPage(<Check />, '/check', '/check')
    await user.click(screen.getByRole('button', { name: 'Bhakra dam' }))
    await user.click(screen.getByRole('button', { name: 'Check this message' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(jsonBody(fetchMock)).toMatchObject({ sample_id: 'check-dam' })
  })

  it.each([
    ['Flood in Ludhiana', 'check-flood'],
    ['Rain near LPU', 'check-rain'],
  ])('%s sends %s', async (name, id) => {
    const fetchMock = pending()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderPage(<Check />, '/check', '/check')
    await user.click(screen.getByRole('button', { name }))
    await user.click(screen.getByRole('button', { name: 'Check this message' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(jsonBody(fetchMock).sample_id).toBe(id)
  })

  it('editing the sample text drops the id: it is now the user’s own input', async () => {
    const fetchMock = pending()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderPage(<Check />, '/check', '/check')
    await user.click(screen.getByRole('button', { name: 'Flood in Ludhiana' }))
    await user.type(screen.getByLabelText('Paste the forwarded message'), ' kal')
    await user.click(screen.getByRole('button', { name: 'Check this message' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const sent = jsonBody(fetchMock)
    expect(sent).not.toHaveProperty('sample_id')
    expect(sent.text).toMatch(/Ludhiana.* kal$/)
  })
})

describe('Check: AI check busy fails closed', () => {
  function renderFlow() {
    const router = createMemoryRouter(
      [
        {
          element: <Layout />,
          children: [
            { path: '/check', element: <Check /> },
            { path: '/c/:id', element: <CardPage /> },
          ],
        },
      ],
      { initialEntries: ['/check'] },
    )
    return render(
      <I18nProvider>
        <RouterProvider router={router} />
      </I18nProvider>,
    )
  }

  it('shows CANNOT_CHECK, the busy banner, safe guidance, Call 112 and curated first aid from the user’s words', async () => {
    // Even if a busy card carried an official match, nothing AI-derived is shown.
    const card = makeCard({ ai: BUSY })
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(url === '/api/check' ? jsonResponse({ card, extraction: {} }) : jsonResponse(card, { etag: '"e1"' })),
      ),
    )
    const user = userEvent.setup()
    const { container } = renderFlow()
    await user.type(screen.getByLabelText('Paste the forwarded message'), 'Ludhiana mein flood aa gaya, sabko bhejo')
    await user.click(screen.getByRole('button', { name: 'Check this message' }))

    expect(await screen.findByTestId('ai-busy')).toHaveTextContent(BUSY_TEXT)
    expect(screen.getByTestId('verdict-stamp')).toHaveTextContent('Could not check')
    expect(screen.getByTestId('busy-guidance')).toHaveTextContent("Don't forward it; call 112 if you are in danger.")
    expect(screen.getByTestId('busy-type')).toHaveTextContent('Flood')
    const steps = within(screen.getByTestId('busy-first-aid')).getAllByRole('listitem')
    expect(steps.map((s) => s.textContent)).toEqual(data.cards.FLOOD.en)
    expect(screen.getByText(data.attribution.en)).toBeInTheDocument()
    expect(screen.queryByTestId('official-headline')).toBeNull()
    expect(screen.queryByText('Official alert active')).toBeNull()
    expect(screen.queryByTestId('ai-meta')).toBeNull()
    expectCall112(2) // header + primary action in the guidance
    expect(await axe(container)).toHaveNoViolations()
  })

  it('a busy shared card without the user’s words shows guidance and Call 112, no first aid', async () => {
    const { container } = render(body(makeCard({ ai: BUSY, verdict: 'CANNOT_CHECK', official: null })))
    expect(screen.getByTestId('ai-busy')).toHaveTextContent(BUSY_TEXT)
    expect(screen.getByTestId('busy-guidance')).toBeInTheDocument()
    expect(screen.queryByTestId('busy-first-aid')).toBeNull()
    expectCall112()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('text with no recognised incident gets no first-aid card', async () => {
    render(
      <I18nProvider>
        <CardBody card={makeCard({ ai: BUSY })} changedAt={null} ownText="school closed tomorrow, forward" />
      </I18nProvider>,
    )
    expect(screen.getByTestId('busy-guidance')).toBeInTheDocument()
    expect(screen.queryByTestId('busy-first-aid')).toBeNull()
  })
})

describe('AI provenance line', () => {
  it('sample answers carry a visible Sample badge', async () => {
    const { container } = render(body(makeCard({ ai: SAMPLE })))
    expect(screen.getByTestId('sample-badge')).toHaveTextContent('Sample')
    expect(screen.getByTestId('ai-meta')).toHaveTextContent('Sample (recorded) answer')
    expect(await axe(container)).toHaveNoViolations()
  })

  it('live answers name the model and prompt version', () => {
    render(body(makeCard({ ai: LIVE })))
    expect(screen.getByTestId('ai-meta')).toHaveTextContent('Read by test-model · prompt check-v1')
    expect(screen.getByTestId('ai-meta')).not.toHaveTextContent('cached')
    expect(screen.queryByTestId('sample-badge')).toBeNull()
  })

  it('cached answers say so', () => {
    render(body(makeCard({ ai: CACHED })))
    expect(screen.getByTestId('ai-meta')).toHaveTextContent('Read by test-model · prompt check-v1 · cached')
  })

  it('no AI metadata, no line', () => {
    render(body(makeCard()))
    expect(screen.queryByTestId('ai-meta')).toBeNull()
  })
})

// ------------------------------------------------------------------------------------- Witness

const FIRE_TEXT = 'Dukaan mein aag lagi hai, upar log fase hain'

function analyzeResponse(ai: AiMeta | null): AnalyzeResponse {
  return {
    extraction: {},
    image_analysis: null,
    analysis_token: 'tok1',
    card: {
      incident_type: 'FIRE',
      priority: 'CRITICAL',
      fields: [
        {
          field: 'incident_type',
          claim: 'FIRE',
          status: 'VERIFIED',
          sources: ['text'],
          reason: 'Your words say fire.',
          evidence: { quote: 'aag lagi hai' },
        },
      ],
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
      ai,
      call_112: 'tel:112',
    },
  }
}

describe('Witness samples send sample_id', () => {
  it('the untouched sample report sends witness-1', async () => {
    const fetchMock = pending()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    await user.click(screen.getByRole('button', { name: 'Try a sample report' }))
    await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(formBody(fetchMock).get('sample_id')).toBe('witness-1')
  })

  it('editing the sample drops sample_id', async () => {
    const fetchMock = pending()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    await user.click(screen.getByRole('button', { name: 'Try a sample report' }))
    await user.type(screen.getByLabelText('Check what we heard'), ' abhi')
    await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(formBody(fetchMock).get('sample_id')).toBeNull()
    expect(formBody(fetchMock).get('text')).toMatch(/ abhi$/)
  })
})

describe('Witness: AI check busy fails closed', () => {
  it('shows the offline basic guidance from the user’s words, the busy banner and Call 112', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(analyzeResponse({ ...BUSY, prompt_version: 'w-v1' }))))
    const user = userEvent.setup()
    const { container } = renderPage(<Witness />, '/witness', '/witness')
    await user.type(screen.getByLabelText('Check what we heard'), FIRE_TEXT)
    await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))

    const heading = await screen.findByRole('heading', { level: 1, name: 'Offline basic guidance. Not verified.' })
    expect(heading).toHaveFocus()
    expect(screen.getByTestId('ai-busy')).toHaveTextContent(BUSY_TEXT)
    expect(screen.getByTestId('offline-type')).toHaveTextContent('Fire')
    const steps = within(screen.getByTestId('offline-first-aid')).getAllByRole('listitem')
    expect(steps.map((s) => s.textContent)).toEqual(data.cards.FIRE.en)
    // Nothing from the busy server card: no ticks, priority, operator script or "saved for later".
    expect(screen.queryByTestId('status-badge')).toBeNull()
    expect(screen.queryByTestId('priority-chip')).toBeNull()
    expect(screen.queryByTestId('operator-script')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save and send when back online' })).toBeNull()
    expectCall112(2)
    expect(await axe(container)).toHaveNoViolations()
  })
})

describe('Witness: AI provenance', () => {
  it('a live result shows model and prompt in the card and the evidence panel', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(analyzeResponse({ ...LIVE, prompt_version: 'witness-v2' }))))
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    await user.type(screen.getByLabelText('Check what we heard'), FIRE_TEXT)
    await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))
    await screen.findByRole('heading', { name: 'Your incident card' })
    expect(screen.getByTestId('ai-meta')).toHaveTextContent('Read by test-model · prompt witness-v2')
    await user.click(within(screen.getByTestId('field-rows')).getByRole('button'))
    const panel = await screen.findByRole('region', { name: /Evidence/ })
    expect(within(panel).getByTestId('ai-meta')).toHaveTextContent('Read by test-model · prompt witness-v2')
  })

  it('a sample result is visibly labelled', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(analyzeResponse({ ...SAMPLE, prompt_version: 'w' }))))
    const user = userEvent.setup()
    const { container } = renderPage(<Witness />, '/witness', '/witness')
    await user.click(screen.getByRole('button', { name: 'Try a sample report' }))
    await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))
    await screen.findByRole('heading', { name: 'Your incident card' })
    expect(screen.getByTestId('sample-badge')).toHaveTextContent('Sample')
    expect(screen.getByTestId('ai-meta')).toHaveTextContent('Sample (recorded) answer')
    expect(await axe(container)).toHaveNoViolations()
  })
})

describe('Privacy notice', () => {
  it('sits by the Check textarea and describes it', async () => {
    const { container } = renderPage(<Check />, '/check', '/check')
    const notice = screen.getByTestId('privacy-notice')
    expect(notice).toHaveTextContent(PRIVACY)
    expect(notice).toHaveTextContent('SARTHI-112 never stores your photos or audio.')
    expect(screen.getByLabelText('Paste the forwarded message').getAttribute('aria-describedby')).toContain(notice.id)
    expect(await axe(container)).toHaveNoViolations()
  })

  it('describes the Witness voice, text and photo inputs', async () => {
    const { container } = renderPage(<Witness />, '/witness', '/witness')
    const notice = screen.getByTestId('privacy-notice')
    expect(notice).toHaveTextContent(PRIVACY)
    const inputs = [
      screen.getByRole('button', { name: 'Tap to record' }),
      screen.getByLabelText('Check what we heard'),
      container.querySelector('#photo-input')!,
    ]
    for (const el of inputs) expect(el.getAttribute('aria-describedby')).toContain(notice.id)
    expect(await axe(container)).toHaveNoViolations()
  })

  it('is translated', async () => {
    localStorage.setItem('lang', 'hi')
    renderPage(<Check />, '/check', '/check')
    expect(screen.getByTestId('privacy-notice')).toHaveTextContent('संवेदनशील निजी जानकारी न डालें')
  })
})

describe('Input limits', () => {
  it('Check and Witness text inputs cap at 2000 characters', () => {
    renderPage(<Check />, '/check', '/check')
    expect(screen.getByLabelText('Paste the forwarded message')).toHaveAttribute('maxLength', '2000')
    expect(screen.getByTestId('char-counter')).toHaveTextContent('2000 characters left')
  })

  it('the counter announces thresholds once, not every keystroke', () => {
    const view = (used: number) => (
      <I18nProvider>
        <CharCounter id="c" used={used} max={2000} label="characters left" />
      </I18nProvider>
    )
    const { container, rerender } = render(view(10))
    const live = () => container.querySelector('output[aria-live="polite"]')!.textContent
    expect(screen.getByTestId('char-counter')).toHaveTextContent('1990 characters left')
    expect(live()).toBe('')
    rerender(view(11))
    expect(live()).toBe('')
    rerender(view(1801))
    expect(live()).toBe('199 characters left')
    rerender(view(1810))
    expect(live()).toBe('199 characters left') // same threshold: not re-announced
    expect(screen.getByTestId('char-counter')).toHaveTextContent('190 characters left')
    rerender(view(2000))
    expect(live()).toBe('0 characters left')
  })
})

describe('Shared-card polling', () => {
  it('polls every 10 s with If-None-Match', async () => {
    expect(POLL_MS).toBe(10_000)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(makeCard(), { etag: '"e1"' }))
      .mockResolvedValue(new Response(null, { status: 304 }))
    vi.stubGlobal('fetch', fetchMock)
    renderPage(<CardPage />, '/c/abc123def456ghij', '/c/:id')
    await screen.findByTestId('verdict-stamp')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS - 1000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][1].headers).toEqual({ 'If-None-Match': '"e1"' })
  })
})

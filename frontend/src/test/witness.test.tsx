import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import { EvidencePanel, highlight } from '@/components/EvidencePanel'
import { pickVoice } from '@/components/Incident'
import type { AnalyzeResponse, IncidentCard } from '@/lib/api'
import { toRect } from '@/lib/boxes'
import { I18nProvider } from '@/lib/i18n'
import { fitWithin } from '@/lib/image'
import CardPage from '@/pages/CardPage'
import Witness, { formatElapsed, SAMPLE_REPORT } from '@/pages/Witness'
import { jsonResponse, makeCard } from './fixtures'
import { renderPage } from './render'

afterEach(() => {
  vi.unstubAllGlobals()
})

function incident(over: Partial<IncidentCard> = {}): IncidentCard {
  return {
    incident_type: 'ROAD_CRASH',
    priority: 'HIGH',
    fields: [
      {
        field: 'incident_type',
        claim: 'ROAD_CRASH',
        status: 'CORROBORATED',
        sources: ['text', 'image'],
        reason: 'Your words and the photo agree.',
        evidence: { value: 'ROAD_CRASH', quote: 'Truck hit a bike', grounded: true },
      },
      {
        field: 'people_involved',
        claim: '2',
        status: 'UNCONFIRMED',
        sources: ['text', 'image'],
        reason: 'You said 2, the photo shows at least 1.',
        evidence: { value: 2, quote: 'do log ghayal hain', grounded: true, image_min: 1 },
      },
      {
        field: 'condition:BLEEDING',
        claim: 'bleeding',
        status: 'CORROBORATED',
        sources: ['text', 'image'],
        reason: 'Your words and the photo agree.',
        evidence: { value: 'BLEEDING', quote: 'khoon nikal raha hai', grounded: true, boxes: [0] },
      },
    ],
    operator_script: {
      en: 'Emergency: road crash near LPU main gate. Caller reports: About 2 people involved.',
      hi: 'आपातकाल: LPU main gate के पास सड़क दुर्घटना।',
      pa: 'ਐਮਰਜੈਂਸੀ: LPU main gate ਦੇ ਨੇੜੇ ਸੜਕ ਹਾਦਸਾ।',
    },
    first_aid: {
      id: 'ROAD_CRASH',
      attribution: { en: 'General guidance based on Indian Red Cross Society and WHO.', hi: 'सामान्य मार्गदर्शन।', pa: 'ਆਮ ਸੇਧ।' },
      steps: { en: ['Stay safe.', 'Call 112.'], hi: ['सुरक्षित रहें।'], pa: ['ਸੁਰੱਖਿਅਤ ਰਹੋ।'] },
    },
    clarifying_question: {
      id: 'people_partial',
      field: 'people_involved',
      text: { en: 'You said 2, the photo shows at least 1. Can you see 2 injured people?', hi: 'सवाल', pa: 'ਸਵਾਲ' },
    },
    location: { lat: 31.2536, lng: 75.7037, accuracy_m: 20 },
    warnings: ['photo_recent'],
    generated_at: '2026-12-09T10:00:00Z',
    ai: null,
    call_112: 'tel:112',
    ...over,
  }
}

function analyzeResponse(card = incident()): AnalyzeResponse {
  return {
    extraction: {},
    image_analysis: {
      incident_type: 'ROAD_CRASH',
      visible_people_min: 1,
      detections: [{ label: 'blood', box_2d: [600, 350, 680, 450], supports: 'BLEEDING' }],
    },
    card,
    analysis_token: 'tok1',
  }
}

function expectCall112() {
  const calls = screen.getAllByTestId('call-112')
  expect(calls.length).toBeGreaterThan(0)
  for (const c of calls) expect(c).toHaveAttribute('href', 'tel:112')
}

async function toResult(fetchMock = vi.fn().mockResolvedValue(jsonResponse(analyzeResponse()))) {
  vi.stubGlobal('fetch', fetchMock)
  const user = userEvent.setup()
  const utils = renderPage(<Witness />, '/witness', '/witness')
  await user.click(screen.getByRole('button', { name: 'Try a sample report' }))
  await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))
  await screen.findByRole('heading', { name: 'Your incident card' })
  return { user, fetchMock, ...utils }
}

describe('pure helpers', () => {
  it('toRect scales [ymin,xmin,ymax,xmax]/1000 to the rendered size', () => {
    expect(toRect([100, 200, 600, 800], 1000, 500)).toEqual({ x: 200, y: 50, width: 600, height: 250 })
    expect(toRect([0, 0, 1000, 1000], 320, 240)).toEqual({ x: 0, y: 0, width: 320, height: 240 })
    expect(toRect([-50, 0, 2000, 500], 100, 100)).toEqual({ x: 0, y: 0, width: 50, height: 100 })
    expect(toRect([500, 500, 400, 600], 100, 100)).toBeNull()
    expect(toRect([1, 2, 3], 100, 100)).toBeNull()
  })

  it('fitWithin keeps aspect ratio, caps the long side, never upscales', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 })
    expect(fitWithin(1200, 4800)).toEqual({ width: 400, height: 1600 })
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
    expect(fitWithin(0, 600)).toEqual({ width: 0, height: 0 })
  })

  it('highlight finds the quote case-insensitively', () => {
    expect(highlight('Do log GHAYAL hain', 'ghayal')).toEqual(['Do log ', 'GHAYAL', ' hain'])
    expect(highlight('abc', 'xyz')).toBeNull()
  })

  it('formats the golden-hour timer', () => {
    expect(formatElapsed(0)).toBe('00:00')
    expect(formatElapsed(125_000)).toBe('02:05')
  })

  it('picks a matching voice or none', () => {
    const v = (lang: string) => ({ lang }) as SpeechSynthesisVoice
    expect(pickVoice([v('en-US'), v('hi-IN')], 'hi')?.lang).toBe('hi-IN')
    expect(pickVoice([v('en-US')], 'en')?.lang).toBe('en-US')
    expect(pickVoice([v('en-US')], 'pa')).toBeNull()
  })
})

describe('Witness report screen', () => {
  it('shows Call 112, labelled inputs and no axe violations', async () => {
    const { container } = renderPage(<Witness />, '/witness', '/witness')
    expectCall112()
    expect(screen.getByLabelText('Check what we heard')).toBeInTheDocument()
    expect(screen.getByLabelText(/Add a photo of the scene/)).toHaveAttribute('capture', 'environment')
    expect(screen.getByRole('button', { name: 'Speak for me' })).toHaveAttribute('aria-pressed', 'false')
    expect(await axe(container)).toHaveNoViolations()
  })

  it('sample fills the transcript; mic unavailable keeps typing available', async () => {
    vi.stubGlobal('MediaRecorder', undefined)
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    await user.click(screen.getByRole('button', { name: 'Try a sample report' }))
    expect((screen.getByLabelText('Check what we heard') as HTMLTextAreaElement).value).toBe(SAMPLE_REPORT)
    await user.click(screen.getByRole('button', { name: 'Tap to record' }))
    expect(await screen.findByText('Microphone is not available. Please type instead.')).toBeInTheDocument()
  })

  it('location denied explains the landmark fallback', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: { getCurrentPosition: (_ok: unknown, err: () => void) => err() },
    })
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    await user.click(screen.getByRole('button', { name: 'Share my location' }))
    expect(await screen.findByText(/name a landmark in your report instead/)).toBeInTheDocument()
  })

  it('analyzing shows the 3-step polite progress and Call 112', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    await user.click(screen.getByRole('button', { name: 'Try a sample report' }))
    await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))
    const steps = await screen.findByTestId('witness-progress')
    expect(steps).toHaveAttribute('aria-live', 'polite')
    expect(within(steps).getByText(/Checking evidence/)).toBeInTheDocument()
    expectCall112()
  })

  it('error state is generic and keeps Call 112', async () => {
    // 4xx keeps this message; network errors and 5xx show offline guidance (witnessOffline.test.tsx).
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"detail":"stack trace"}', { status: 429 })))
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    await user.click(screen.getByRole('button', { name: 'Try a sample report' }))
    await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('call 112 now')
    expect(screen.queryByText(/stack trace/)).toBeNull()
    expectCall112()
  })

  it('empty report asks for text without calling the API', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Please say or type')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Witness result', () => {
  it('renders card, priority text, badges with text, script, first aid; no axe violations', async () => {
    const { container, fetchMock } = await toResult()
    const body = fetchMock.mock.calls[0][1].body as FormData
    expect(body.get('text')).toBe(SAMPLE_REPORT)
    expect(body.get('captured_at')).toBeTruthy()
    expect(document.activeElement).toHaveTextContent('Your incident card')
    expect(screen.getByTestId('priority-chip')).toHaveTextContent('Priority: High')
    expect(screen.getByTestId('incident-type')).toHaveTextContent('Road crash')
    for (const b of screen.getAllByTestId('status-badge')) expect(b.textContent?.trim().length).toBeGreaterThan(1)
    expect(screen.getByTestId('operator-script')).toHaveAttribute('lang', 'en')
    expect(screen.getByText('Photo taken just now.')).toBeInTheDocument()
    expect(screen.getByRole('timer')).toHaveAttribute('aria-live', 'off')
    expectCall112()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('clarifying buttons call the API and update the row', async () => {
    const answered = incident({
      clarifying_question: null,
      fields: incident().fields.map((f) =>
        f.field === 'people_involved'
          ? { ...f, status: 'USER_CONFIRMED', claim: '1', reason: 'You corrected this; the photo agrees.' }
          : f,
      ),
    })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(analyzeResponse()))
      .mockResolvedValueOnce(jsonResponse({ card: answered, analysis_token: 'tok2' }))
    const { user } = await toResult(fetchMock)
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Your incident card' }))
    await user.click(screen.getByRole('button', { name: 'No' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(fetchMock.mock.calls[1][0]).toBe('/api/witness/clarify')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      analysis_token: 'tok1',
      question_id: 'people_partial',
      answer: 'no',
    })
    const row = document.querySelector('[data-field="people_involved"]') as HTMLElement
    await waitFor(() => expect(within(row).getByTestId('status-badge')).toHaveTextContent('You confirmed'))
    expect(screen.queryByRole('button', { name: 'Not sure' })).toBeNull()
  })

  it('stale question (409) closes quietly', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(analyzeResponse()))
      .mockResolvedValueOnce(new Response('{}', { status: 409 }))
    const { user } = await toResult(fetchMock)
    await user.click(screen.getByRole('button', { name: 'Yes' }))
    expect(await screen.findByText('That question is closed. The card is unchanged.')).toBeInTheDocument()
    expectCall112()
  })

  it('a row opens the evidence panel with the quote highlighted', async () => {
    const { user } = await toResult()
    const row = document.querySelector('[data-field="people_involved"] button') as HTMLElement
    await user.click(row)
    expect(row).toHaveAttribute('aria-expanded', 'true')
    const quote = await screen.findByTestId('quote-in-transcript')
    expect(within(quote).getByText('do log ghayal hain').tagName).toBe('MARK')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByTestId('quote-in-transcript')).toBeNull()
    expect(row).toHaveFocus()
  })

  it('read aloud without a voice says so', async () => {
    vi.stubGlobal('speechSynthesis', { getVoices: () => [], speak: vi.fn(), cancel: vi.fn() })
    const { user } = await toResult()
    await user.click(screen.getByRole('button', { name: 'Read aloud' }))
    expect(await screen.findByText(/No voice for this language/)).toBeInTheDocument()
  })

  it('creates a responder link', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(analyzeResponse()))
      .mockResolvedValueOnce(jsonResponse({ card_id: 'card123abc456' }))
    const { user } = await toResult(fetchMock)
    await user.click(screen.getByRole('button', { name: 'Create responder link' }))
    expect(await screen.findByRole('link', { name: 'Open responder card' })).toHaveAttribute('href', '/c/card123abc456')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ analysis_token: 'tok1' })
  })
})

describe('Evidence panel photo boxes', () => {
  it('draws labelled boxes scaled to the image', () => {
    render(
      <I18nProvider>
        <EvidencePanel
          check={incident().fields[2]}
          transcript={SAMPLE_REPORT}
          photoUrl="blob:x"
          detections={[{ label: 'blood', box_2d: [600, 350, 680, 450], supports: 'BLEEDING' }]}
          onClose={() => {}}
        />
      </I18nProvider>,
    )
    const img = screen.getByAltText('Your photo') as HTMLImageElement
    Object.defineProperty(img, 'naturalWidth', { value: 1000 })
    Object.defineProperty(img, 'naturalHeight', { value: 500 })
    img.dispatchEvent(new Event('load'))
    return waitFor(() => {
      // The labelled box (the panel may draw a keyline rect under it).
      const rect = Array.from(document.querySelectorAll('rect')).find((r) => r.querySelector('title'))!
      expect(rect.getAttribute('x')).toBe('350')
      expect(rect.getAttribute('y')).toBe('300')
      expect(rect.querySelector('title')?.textContent).toBe('blood')
    })
  })
})

describe('Witness card page (responder view)', () => {
  it('renders read-only witness card with Call 112, map link, no transcript, no axe violations', async () => {
    const card = makeCard({
      kind: 'witness',
      verdict: null,
      risk: null,
      official: null,
      claim_fields: [],
      match_reasons: [],
      witness: incident({ clarifying_question: null }),
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(card, { etag: '"w1"' })))
    const { container } = renderPage(<CardPage />, '/c/abc123def456ghij', '/c/:id')
    expect(await screen.findByTestId('priority-chip')).toHaveTextContent('High')
    expect(screen.getByRole('link', { name: /Open location in Google Maps/ })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=31.2536,75.7037',
    )
    expect(screen.queryByText(SAMPLE_REPORT)).toBeNull()
    expect(screen.queryByRole('img', { name: 'Your photo' })).toBeNull()
    expect(screen.getByText(/expires at/)).toBeInTheDocument()
    expectCall112()
    expect(await axe(container)).toHaveNoViolations()
  })
})

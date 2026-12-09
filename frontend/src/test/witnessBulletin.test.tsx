import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import { cardStamp, formatCoords, ticketId } from '@/components/witness/helpers'
import type { AnalyzeResponse, IncidentCard, VerificationCheck } from '@/lib/api'
import Witness from '@/pages/Witness'
import { jsonResponse } from './fixtures'
import { renderPage } from './render'

afterEach(() => vi.unstubAllGlobals())

// Emoji and emoji-like status symbols are on the kill list: status is SVG + words.
const EMOJI = /[←-⇿⌀-⏿①-➿⬀-⯿\u{1F000}-\u{1FAFF}]/u

const row = (over: Partial<VerificationCheck>): VerificationCheck => ({
  field: 'incident_type',
  claim: 'ROAD_CRASH',
  status: 'CORROBORATED',
  sources: ['text'],
  reason: 'r',
  evidence: {},
  ...over,
})

function card(over: Partial<IncidentCard> = {}): IncidentCard {
  return {
    incident_type: 'ROAD_CRASH',
    priority: 'HIGH',
    fields: [
      row({ evidence: { quote: 'Truck hit a bike', grounded: true } }),
      row({ field: 'condition:BLEEDING', claim: 'bleeding', status: 'UNCONFIRMED', evidence: { quote: 'khoon nikal raha hai' } }),
      row({ field: 'location', claim: 'LPU main gate', status: 'VERIFIED', evidence: { distance_m: 120 } }),
    ],
    operator_script: { en: 'Emergency: road crash.', hi: 'सड़क दुर्घटना।', pa: 'ਸੜਕ ਹਾਦਸਾ।' },
    first_aid: { id: 'ROAD_CRASH', attribution: { en: 'A.', hi: 'A.', pa: 'A.' }, steps: { en: ['Stay safe.'], hi: ['x'], pa: ['x'] } },
    clarifying_question: null,
    location: { lat: 31.2536, lng: 75.7037, accuracy_m: 20 },
    warnings: [],
    generated_at: '2026-12-09T10:00:00Z',
    ai: null,
    call_112: 'tel:112',
    ...over,
  }
}

const response = (c = card()): AnalyzeResponse => ({ extraction: {}, image_analysis: null, card: c, analysis_token: 'tok1' })

describe('witness helpers', () => {
  it('stamps the card from its rows: conflict wins, own confirmation is not verification', () => {
    expect(cardStamp(card())).toBe('CORROBORATED')
    expect(cardStamp(card({ fields: [row({ status: 'VERIFIED' })] }))).toBe('VERIFIED')
    expect(cardStamp(card({ fields: [row({ status: 'USER_CONFIRMED' })] }))).toBe('UNCONFIRMED')
    expect(cardStamp(card({ fields: [row({ status: 'VERIFIED' }), row({ field: 'people_involved', status: 'CONFLICT' })] }))).toBe('CONFLICT')
    expect(cardStamp(card({ warnings: ['analysis_failed'] }))).toBe('NEEDS_REVIEW')
  })

  it('ticket id is stable, short and not the analysis token', () => {
    const id = ticketId(card())
    expect(id).toMatch(/^WR-[0-9A-Z]{4}-[0-9A-Z]{2}$/)
    expect(ticketId(card())).toBe(id)
    expect(ticketId(card({ generated_at: '2026-12-09T10:00:01Z' }))).not.toBe(id)
  })

  it('formats coordinates for the mono line', () => {
    expect(formatCoords(31.2536, 75.7037, 20.4)).toBe('31.25360, 75.70370 · ±20 m')
  })
})

describe('Witness dispatch form', () => {
  it('numbers the four steps as a ruled step list, with no emoji', () => {
    renderPage(<Witness />, '/witness', '/witness')
    const list = screen.getByRole('list', { name: 'Report steps' })
    const items = within(list).getAllByRole('listitem')
    expect(items.map((li) => li.textContent)).toEqual(['01What’s happening', '02Photo', '03Location', '04Review'])
    expect(items[0]).toHaveAttribute('aria-current', 'step')
    for (const name of ['What’s happening', 'Photo (optional)', 'Location', 'Review']) {
      expect(screen.getByRole('heading', { level: 2, name: new RegExp(name.replace(/[()]/g, '\\$&')) })).toBeInTheDocument()
    }
    expect(screen.getByRole('form').textContent).not.toMatch(EMOJI)
  })

  it('Next and Back move one decision at a time and focus the step heading', async () => {
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    const list = screen.getByRole('list', { name: 'Report steps' })
    await user.click(screen.getAllByRole('button', { name: 'Next' })[0])
    expect(within(list).getAllByRole('listitem')[1]).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('heading', { name: /Photo \(optional\)/ })).toHaveFocus()
    await user.click(screen.getAllByRole('button', { name: 'Back' })[0])
    expect(within(list).getAllByRole('listitem')[0]).toHaveAttribute('aria-current', 'step')
    // Focus anywhere in a step makes it current (desktop keeps every step on the page).
    await user.click(screen.getByRole('button', { name: 'Share my location' }))
    expect(within(list).getAllByRole('listitem')[2]).toHaveAttribute('aria-current', 'step')
  })

  it('the review step summarises the report and holds the submit button', async () => {
    const user = userEvent.setup()
    renderPage(<Witness />, '/witness', '/witness')
    const review = screen.getByRole('region', { name: /Review/ })
    expect(within(review).getByText('Nothing written yet.')).toBeInTheDocument()
    expect(within(review).getByText('Location not shared.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Check what we heard'), 'Fire on the second floor')
    expect(within(review).getByText('Fire on the second floor')).toBeInTheDocument()
    expect(within(review).getByRole('button', { name: 'Check and prepare handoff' })).toHaveAttribute('type', 'submit')
  })
})

describe('Witness result as a ticket with footnoted sources', () => {
  async function toResult() {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(response())))
    const user = userEvent.setup()
    const utils = renderPage(<Witness />, '/witness', '/witness')
    await user.type(screen.getByLabelText('Check what we heard'), 'Truck hit a bike, khoon nikal raha hai')
    await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))
    await screen.findByRole('heading', { name: 'Your incident card' })
    return utils
  }

  it('renders the ticket with its stamp, mono id and claims citing numbered sources', async () => {
    const { container } = await toResult()
    const ticket = screen.getByTestId('ticket')
    expect(ticket).toHaveAttribute('data-status', 'CORROBORATED')
    expect(within(ticket).getByTestId('stamp')).toHaveAttribute('data-status', 'CORROBORATED')
    expect(within(ticket).getByTestId('incident-type')).toHaveTextContent('Road crash')

    const notes = screen.getByTestId('footnotes')
    const items = within(notes).getAllByRole('listitem')
    expect(items).toHaveLength(3) // two quotes from the report + the GPS fix
    expect(items[0]).toHaveTextContent('“Truck hit a bike”')
    expect(items[1]).toHaveTextContent('“khoon nikal raha hai”')
    expect(items[2]).toHaveTextContent('31.25360, 75.70370 · ±20 m')

    const refs = within(ticket).getAllByRole('link', { name: /^Evidence \d$/ })
    expect(refs.map((a) => a.getAttribute('href'))).toEqual(['#note-wn-1', '#note-wn-2', '#note-wn-3'])
    for (const a of refs) expect(document.getElementById(a.getAttribute('href')!.slice(1))).not.toBeNull()
    // Every note links back to the claim that cites it.
    expect(within(items[0]).getByRole('link', { name: 'Back to claim 1' })).toHaveAttribute('href', '#ref-wn-1')
    expect(document.getElementById('ref-wn-1')).not.toBeNull()
    expect(container.querySelector('main')?.textContent ?? container.textContent).not.toMatch(EMOJI)
    // One axe pass over this page can take over a second on a loaded machine: give waitFor room.
    await waitFor(async () => expect(await axe(container)).toHaveNoViolations(), { timeout: 10_000 })
  })
})

describe('Witness offline result', () => {
  it('is stamped Not verified, static, and keeps Call 112 first in the action column', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    try {
      const user = userEvent.setup()
      renderPage(<Witness />, '/witness', '/witness')
      await user.type(screen.getByLabelText('Check what we heard'), 'Dukaan mein aag lagi hai')
      await user.click(screen.getByRole('button', { name: 'Check and prepare handoff' }))
      await screen.findByRole('heading', { level: 1, name: 'Offline basic guidance. Not verified.' })
      const stamp = screen.getByTestId('stamp')
      expect(stamp).toHaveAttribute('data-status', 'OFFLINE')
      expect(stamp).toHaveTextContent('Not verified')
      expect(stamp).not.toHaveAttribute('data-animated')
      expect(screen.queryByTestId('ticket')).toBeNull()
      expect(screen.getAllByTestId('call-112').length).toBeGreaterThan(1)
    } finally {
      delete (navigator as { onLine?: boolean }).onLine
    }
  })
})

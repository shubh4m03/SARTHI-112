import { screen, waitFor, within } from '@testing-library/react'
import { axe } from 'vitest-axe'
import { resetAppConfigCache } from '@/components/bulletin/useAppConfig'
import NUMBERS from '@/data/offline_numbers.json'
import { SEED_LEAD, SEED_STORIES, SEED_TICKET, SIMULATED_MARKER, type BulletinHeadline } from '@/data/seedHeadlines'
import Home from '@/pages/Home'
import { renderPage } from './render'

const EMPTY =
  'No active verified alerts in the bulletin right now. No alert does not mean safe. If you see danger, call 112.'
const SHA = '0123456789abcdef'.repeat(4)
const APK = { url: 'https://example.test/sarthi-112.apk', sha256: SHA }
const ATTRIBUTION =
  'SARTHI-112 Mesh is built on protestchat, an open-source BLE mesh messenger (MIT licence), extended during this hackathon to relay and verify SARTHI-112 cards.'

function stubConfig(body: unknown) {
  const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => body }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  resetAppConfigCache()
  stubConfig({ android_apk: null })
})
afterEach(() => {
  vi.unstubAllGlobals()
  resetAppConfigCache()
})

describe('Home', () => {
  it('shows Call 112 as a plain, never-disabled tel: link', () => {
    renderPage(<Home />)
    for (const call of [screen.getByTestId('call-112'), screen.getByTestId('call-112-bar')]) {
      expect(call).toHaveAttribute('href', 'tel:112')
      expect(call).toHaveTextContent('Call 112')
      expect(call).not.toHaveAttribute('aria-disabled')
    }
  })

  it('keeps the positioning line as the page h1, under the full masthead and ticker', () => {
    renderPage(<Home />)
    expect(screen.getByRole('heading', { level: 1, name: "Information goes stale. Actions shouldn't." })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByTestId('masthead-block')).toHaveAttribute('data-variant', 'full')
    expect(screen.getByTestId('ticker')).toHaveTextContent('(simulated)')
  })

  it('leads with the seed lead story and a 2x2 grid of stories, each marked simulated and striped by status', () => {
    renderPage(<Home />)
    const feed = screen.getByTestId('bulletin')
    expect(feed).toHaveTextContent('01Lead · Official')
    const lead = within(feed).getByTestId('lead-story')
    expect(within(lead).getByRole('heading', { level: 2 })).toHaveTextContent(SEED_LEAD.headline)
    expect(lead).toHaveClass('border-l-[10px]', 'border-l-st-verified')
    expect(lead).toHaveTextContent(SIMULATED_MARKER)
    expect(screen.getByRole('region', { name: SEED_LEAD.headline })).toBe(feed)

    const stories = within(feed).getAllByTestId('story')
    expect(stories.map((s) => s.dataset.status)).toEqual(SEED_STORIES.map((s) => s.status))
    for (const story of stories) {
      expect(story).toHaveClass('border-l-8')
      expect(story).toHaveTextContent(SIMULATED_MARKER)
    }
    expect(stories[0].parentElement).toHaveClass('desk:grid-cols-2')
    const struck = stories.find((s) => s.dataset.superseded === 'true')!
    expect(within(struck).getByRole('heading', { level: 3 })).toHaveClass('line-through')
    expect(struck).toHaveTextContent('Replaced by Relief Centre B · 23:52')
    expect(screen.queryByTestId('bulletin-empty')).toBeNull()
  })

  it('shows the exact empty state when the feed is empty', () => {
    renderPage(<Home headlines={[]} />)
    expect(screen.getByTestId('bulletin-empty')).toHaveTextContent(EMPTY)
    expect(screen.queryByTestId('lead-story')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: "Information goes stale. Actions shouldn't." })).toBeInTheDocument()
  })

  it('renders phase 2 headlines in the same layout, the lead linked to its card', () => {
    const feed: BulletinHeadline[] = [
      { id: 'a', status: 'VERIFIED', headline: 'Real lead', href: '/c/abc', simulated: false },
      { id: 'b', status: 'REVOKED', headline: 'Withdrawn shelter', simulated: false },
    ]
    renderPage(<Home headlines={feed} />)
    expect(within(screen.getByTestId('lead-story')).getByRole('link', { name: 'Real lead' })).toHaveAttribute('href', '/c/abc')
    expect(screen.getAllByTestId('story').map((s) => s.dataset.status)).toEqual(['REVOKED'])
  })

  it('offers the Act-now links (witness first and inverted, then check and the demo)', () => {
    renderPage(<Home />)
    const panel = screen.getByTestId('act-now')
    expect(within(panel).getByRole('heading', { name: /Act now/i })).toBeInTheDocument()
    const links = within(panel).getAllByTestId('act-link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/witness', '/check', '/demo'])
    expect(links[0]).toHaveAccessibleName(/I'm witnessing an emergency/)
    expect(links[0]).toHaveClass('bg-ink', 'text-paper', 'act-link')
    expect(links[1]).toHaveAccessibleName(/I received a message/)
  })

  it('shows the example action card, marked simulated, with checks and a validity clock', () => {
    renderPage(<Home />)
    const ticket = screen.getByRole('article', { name: 'Example action card (simulated)' })
    expect(ticket).toHaveTextContent('ACTION CARD · SIMULATED')
    expect(ticket).toHaveTextContent(SIMULATED_MARKER)
    expect(ticket).toHaveTextContent(SEED_TICKET.title)
    for (const c of SEED_TICKET.checks) expect(ticket).toHaveTextContent(c.key)
    expect(within(ticket).getByTestId('ticket-countdown')).toHaveTextContent(/\d{2}:\d{2}:\d{2}/)
  })

  it('lists every emergency number as a tel: link', () => {
    renderPage(<Home />)
    const box = screen.getByTestId('numbers-table')
    expect(box).toHaveTextContent('03Emergency numbers')
    const links = within(box).getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(NUMBERS.map((n) => `tel:${n.number.replace(/\D/g, '')}`))
    for (const n of NUMBERS) expect(box).toHaveTextContent(n.label.en)
  })

  it('hides mesh mode when no APK is configured', async () => {
    const fetchMock = stubConfig({ android_apk: null })
    renderPage(<Home />)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/app-config', {}))
    expect(screen.queryByTestId('mesh-block')).toBeNull()
    expect(screen.queryByText(/Download Android app/)).toBeNull()
  })

  it('shows mesh mode after the actions in the sidebar when an APK is configured', async () => {
    stubConfig({ android_apk: APK })
    renderPage(<Home />)
    const block = await screen.findByTestId('mesh-block')
    expect(within(block).getByRole('heading', { level: 3, name: 'Pass verified cards phone-to-phone over Bluetooth' })).toBeInTheDocument()
    expect(within(block).getByTestId('mesh-download')).toHaveAttribute('href', APK.url)
    expect(within(block).getByTestId('mesh-sha')).toHaveTextContent(`SHA-256: ${SHA}`)
    expect(block).toHaveTextContent(ATTRIBUTION)
    const actNow = screen.getByTestId('act-now')
    const numbers = screen.getByTestId('numbers-table')
    expect(screen.getByTestId('home-sidebar')).toContainElement(block)
    expect(actNow.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(block.compareDocumentPosition(numbers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('explains how a living card works in three ruled steps, beside the example card in the main column', () => {
    renderPage(<Home />)
    const how = screen.getByTestId('how-it-works')
    expect(screen.getByRole('region', { name: /How a living card works/ })).toBe(how)
    expect(how).toHaveTextContent('04How a living card works')
    const steps = within(within(how).getByTestId('how-steps')).getAllByRole('listitem')
    expect(steps).toHaveLength(3)
    expect(steps[0]).toHaveTextContent(/Gemini reads the voice note, photo or forward/)
    expect(steps[1]).toHaveTextContent(/Gemini never decides/)
    expect(steps[2]).toHaveTextContent(/re-checks on every open/)
    for (const step of steps) expect(step).toHaveClass('border-t', 'border-rule')
    expect(screen.getByTestId('home-main')).toContainElement(how)
    expect(how).toContainElement(screen.getByTestId('ticket'))
  })

  it('keeps the sidebar sticky from 1024px and orders the single column for mobile', () => {
    renderPage(<Home />)
    expect(screen.getByTestId('home-sidebar')).toHaveClass(
      'min-[1024px]:sticky',
      'min-[1024px]:top-4',
      'min-[1024px]:max-h-[calc(100vh-32px)]',
      'min-[1024px]:overflow-auto',
      'min-[1024px]:self-start',
    )
    const order = (el: HTMLElement) => Number([...el.classList].find((c) => /^order-\d$/.test(c))?.slice(6))
    const blocks = [
      screen.getByTestId('bulletin').parentElement!,
      screen.getByTestId('act-now'),
      screen.getByTestId('how-it-works'),
      screen.getByTestId('numbers-table').parentElement!,
    ]
    const orders = blocks.map(order)
    expect(orders).toEqual([...orders].sort((a, b) => a - b))
    expect(orders.every(Number.isFinite)).toBe(true)
  })

  it('has no axe violations, with seed headlines, mesh mode, or an empty feed', async () => {
    const seeded = renderPage(<Home apk={APK} />)
    await screen.findByTestId('mesh-block')
    expect(await axe(seeded.container)).toHaveNoViolations()
    seeded.unmount()
    const empty = renderPage(<Home headlines={[]} apk={null} />)
    expect(await axe(empty.container)).toHaveNoViolations()
  })
})

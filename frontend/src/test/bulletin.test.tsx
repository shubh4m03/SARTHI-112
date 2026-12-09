// Live Bulletin primitives (design/home-reference.html): stamps carry words, the ticker can be stopped,
// Call 112 is in the util bar and the phone action bar and never animates, the edition line keeps its
// dateline format, stories carry status stripes, the mesh block only appears when an APK is configured,
// and every seed headline is visibly marked simulated.
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { axe } from 'vitest-axe'
import { ActLink } from '@/components/bulletin/ActLink'
import { EditionLine } from '@/components/bulletin/EditionLine'
import { FootnoteRef, Footnotes, footnoteNumber, type Footnote } from '@/components/bulletin/Footnotes'
import { LeadStory } from '@/components/bulletin/LeadStory'
import { Masthead } from '@/components/bulletin/Masthead'
import { MeshBlock, MeshLine } from '@/components/bulletin/MeshBlock'
import { NumbersTable } from '@/components/bulletin/NumbersTable'
import { PrincipleStrip } from '@/components/bulletin/PrincipleStrip'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { Stamp, type StampStatus } from '@/components/bulletin/Stamp'
import { Story } from '@/components/bulletin/Story'
import { Ticker, type TickerItem } from '@/components/bulletin/Ticker'
import { Ticket } from '@/components/bulletin/Ticket'
import { editionOfDay, formatClock, formatEdition, istParts } from '@/components/bulletin/time'
import { resetAppConfigCache } from '@/components/bulletin/useAppConfig'
import { ALL_SEED, SEED_LEAD, SEED_STORIES, SEED_TICKER, SEED_TICKET, SIMULATED_MARKER } from '@/data/seedHeadlines'
import { I18nProvider } from '@/lib/i18n'
import { REDUCED_MOTION_QUERY } from '@/lib/motion'
import { renderPage } from './render'

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => ({
      matches: reduce && q === REDUCED_MOTION_QUERY,
      media: q,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

const wrap = (ui: ReactNode) =>
  render(
    <I18nProvider>
      <MemoryRouter>{ui}</MemoryRouter>
    </I18nProvider>,
  )

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  resetAppConfigCache()
})

const ALL: StampStatus[] = ['VERIFIED', 'CORROBORATED', 'UNCONFIRMED', 'SUPERSEDED', 'REVOKED', 'EXPIRED', 'CONFLICT', 'NEEDS_REVIEW', 'OFFLINE']
const WORDS: Record<StampStatus, string> = {
  VERIFIED: 'Verified',
  CORROBORATED: 'Corroborated',
  UNCONFIRMED: 'Unconfirmed',
  SUPERSEDED: 'Superseded',
  REVOKED: 'Revoked',
  EXPIRED: 'Expired',
  CONFLICT: 'Conflict',
  NEEDS_REVIEW: 'Needs review',
  OFFLINE: 'Offline: not re-checked',
}

describe('Stamp', () => {
  it.each(ALL)('%s has a text equivalent, and its drawing is hidden from assistive tech', (status) => {
    stubReducedMotion(false)
    wrap(<Stamp status={status} />)
    const stamp = screen.getByTestId('stamp')
    expect(stamp).toHaveAttribute('data-status', status)
    expect(stamp).toHaveTextContent(WORDS[status])
    for (const svg of stamp.querySelectorAll('svg')) expect(svg).toHaveAttribute('aria-hidden', 'true')
  })

  it('every status has its own words (colour is never the only signal)', () => {
    expect(new Set(Object.values(WORDS)).size).toBe(ALL.length)
  })

  it('draws VERIFIED once on first appearance', () => {
    stubReducedMotion(false)
    wrap(<Stamp status="VERIFIED" />)
    const stamp = screen.getByTestId('stamp')
    expect(stamp).toHaveAttribute('data-animated', 'true')
    expect(stamp.querySelector('.stamp-draw')).not.toBeNull()
  })

  it.each(['REVOKED', 'EXPIRED', 'CONFLICT', 'NEEDS_REVIEW', 'OFFLINE'] as const)('%s never animates', (status) => {
    stubReducedMotion(false)
    wrap(<Stamp status={status} />)
    const stamp = screen.getByTestId('stamp')
    expect(stamp).not.toHaveAttribute('data-animated')
    expect(stamp.querySelector('.stamp-draw, .stamp-ink-in')).toBeNull()
  })

  it('is static under reduced motion', () => {
    stubReducedMotion(true)
    wrap(<Stamp status="VERIFIED" />)
    const stamp = screen.getByTestId('stamp')
    expect(stamp).not.toHaveAttribute('data-animated')
    expect(stamp.querySelector('.stamp-draw, .stamp-ink-in')).toBeNull()
  })

  it('translates its words', () => {
    localStorage.setItem('lang', 'hi')
    wrap(<Stamp status="REVOKED" />)
    expect(screen.getByTestId('stamp')).toHaveTextContent('रद्द')
  })
})

const ITEMS: TickerItem[] = [
  { id: 'a', text: 'Flood warning: Sutlej rising near Ludhiana', href: '/c/A1', at: '2026-12-09T18:30:00Z' },
  { id: 'b', text: 'Shelter open at Govt School, Phillaur', status: 'CORROBORATED' },
]

describe('Ticker', () => {
  it('renders nothing when there are no headlines', () => {
    wrap(<Ticker items={[]} />)
    expect(screen.queryByTestId('ticker')).toBeNull()
  })

  it('scrolls for 48 s, and the visible Pause / Play button stops and restarts it', async () => {
    stubReducedMotion(false)
    const user = userEvent.setup()
    wrap(<Ticker items={ITEMS} />)
    const region = screen.getByRole('region', { name: 'Verified headlines' })
    const track = screen.getByTestId('ticker-track')
    expect(track).toHaveClass('ticker-run')
    expect(track).toHaveAttribute('data-paused', 'false')
    expect(within(region).getByText('Verified', { selector: 'span' })).toHaveClass('bg-ink', 'text-paper')

    const pause = screen.getByRole('button', { name: 'Pause headlines' })
    expect(pause).toHaveTextContent('Pause')
    await user.click(pause)
    expect(track).toHaveAttribute('data-paused', 'true')
    const play = screen.getByRole('button', { name: 'Play headlines' })
    expect(play).toHaveTextContent('Play')
    await user.click(play)
    expect(track).toHaveAttribute('data-paused', 'false')
    expect(screen.getByRole('button', { name: 'Pause headlines' })).toBeInTheDocument()

    // One readable, linked copy; the loop copy is hidden and holds no links.
    expect(within(region).getAllByRole('link', { name: /Flood warning/ })).toHaveLength(1)
    const hidden = region.querySelector('ul[aria-hidden="true"]')
    expect(hidden).not.toBeNull()
    expect(hidden?.querySelector('a')).toBeNull()
    const first = region.querySelector('ul')!
    expect(within(first).getByText('00:00')).toBeInTheDocument()
    // Status-coloured mono tags with words, never colour alone.
    expect(within(first).getByText('CORROBORATED')).toHaveClass('font-mono', 'text-st-corroborated')
  })

  it('is a static list without a pause button under reduced motion', () => {
    stubReducedMotion(true)
    wrap(<Ticker items={ITEMS} />)
    const track = screen.getByTestId('ticker-track')
    expect(track).not.toHaveClass('ticker-run')
    expect(track).not.toHaveAttribute('data-paused')
    expect(screen.queryByRole('button', { name: /headlines/ })).toBeNull()
    expect(track.querySelectorAll('ul')).toHaveLength(1)
  })

  it('has no axe violations', async () => {
    stubReducedMotion(false)
    const { container } = wrap(<Ticker items={ITEMS} />)
    expect(await axe(container)).toHaveNoViolations()
  })
})

describe('Shell: Call 112', () => {
  const MOTION = /animate|transition|motion|rise-in|stamp|ticker|draw|slam|swap|fade|spin|pulse|drift/i

  function expectStaticCall(el: HTMLElement) {
    expect(el.tagName).toBe('A')
    expect(el).toHaveAttribute('href', 'tel:112')
    expect(el).toHaveTextContent('Call 112')
    expect(el).not.toHaveAttribute('aria-disabled')
    expect(el).not.toHaveAttribute('disabled')
    expect(el).toHaveClass('bg-sos', 'text-white')
    expect(el.className).not.toMatch(MOTION)
    expect(el.getAttribute('style') ?? '').not.toMatch(/animation|transition/i)
    for (const attr of el.getAttributeNames()) expect(attr).not.toMatch(/^data-(animated|motion)/)
    // No ancestor animates it either.
    for (let p = el.parentElement; p; p = p.parentElement) expect(p.className).not.toMatch(/\b(rise-in|ticker-run|stamp-slam|headline-swap|hero-fade)\b/)
  }

  it('is in the util bar and in the phone action bar, both plain tel: links that never animate', () => {
    stubReducedMotion(false)
    renderPage(<p>Page body</p>)
    const header = screen.getByRole('banner')
    const call = within(within(header).getByTestId('util-bar')).getByTestId('call-112')
    expectStaticCall(call)

    const bar = screen.getByRole('navigation', { name: 'Emergency actions' })
    const barCall = within(bar).getByTestId('call-112-bar')
    expectStaticCall(barCall)
    expect(barCall).toHaveClass('min-h-14', 'w-full')
    expect(within(bar).getByRole('link', { name: /^Report/ })).toHaveAttribute('href', '/witness')
  })

  it('Home gets the full masthead, the edition line and the seed ticker, and has no axe violations', async () => {
    stubReducedMotion(false)
    const { container } = renderPage(<h1>Front page</h1>)
    expect(screen.getByTestId('masthead')).toHaveTextContent(/SARTHI-112\s+Live\s+Bulletin/)
    expect(screen.getByTestId('masthead-block')).toHaveAttribute('data-variant', 'full')
    expect(screen.getByText('Verified emergency actions · India')).toBeInTheDocument()
    expect(screen.getByTestId('edition-line')).toHaveTextContent(/EDITION (\d{4}|—) · EVERY STATUS RE-VERIFIED ON VIEW$/)
    const ticker = screen.getByTestId('ticker')
    expect(ticker).toHaveTextContent('Demo DDMA (simulated)')
    expect(screen.getByTestId('paper-texture')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByTestId('principle-strip')).toHaveTextContent('IV · Humans')
    expect(screen.getByRole('link', { name: 'Offline help' })).toHaveAttribute('href', '/offline')
    expect(await axe(container)).toHaveNoViolations()
  })

  it('other pages get the compact masthead and no ticker', async () => {
    stubReducedMotion(false)
    const { container } = renderPage(<h1>Check</h1>, '/check', '/check')
    expect(screen.getByTestId('masthead-block')).toHaveAttribute('data-variant', 'compact')
    expect(screen.getByTestId('edition-line')).toBeInTheDocument()
    expect(screen.queryByTestId('ticker')).toBeNull()
    expect(screen.getByRole('link', { name: 'Check a message' })).toHaveAttribute('aria-current', 'page')
    expect(await axe(container)).toHaveNoViolations()
  })

  it('switches language from the util bar', async () => {
    const user = userEvent.setup()
    renderPage(<p>Body</p>)
    await user.click(screen.getByRole('button', { name: 'हिं, Hindi' }))
    expect(screen.getByRole('button', { name: 'हिं, Hindi' })).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.lang).toBe('hi')
  })

  it('gives each language button an accessible name that starts with its visible text', async () => {
    renderPage(<p>Body</p>)
    const bar = screen.getByTestId('util-bar')
    for (const [visible, name] of [['EN', 'EN, English'], ['हिं', 'हिं, Hindi'], ['ਪੰ', 'ਪੰ, Punjabi']]) {
      const button = within(bar).getByRole('button', { name })
      expect(button).toHaveTextContent(visible)
      expect(button.getAttribute('aria-label')?.startsWith(visible)).toBe(true)
    }
    expect(await axe(bar, { runOnly: { type: 'rule', values: ['label-content-name-mismatch', 'button-name'] } })).toHaveNoViolations()
  })
})

describe('Edition line', () => {
  const AT = new Date('2026-12-09T18:44:00Z') // 00:14 IST on Thu 10 Dec 2026

  it('formats live dot, IST dateline, the day\'s edition and the re-verified notice', () => {
    wrap(<EditionLine now={AT} />)
    const line = screen.getByTestId('edition-line')
    expect(line.textContent).toBe('LIVE · THU 10 DEC 2026 · 00:14 IST · EDITION — · EVERY STATUS RE-VERIFIED ON VIEW')
    const dot = line.querySelector('.rounded-full')!
    expect(dot).toHaveAttribute('aria-hidden', 'true')
    expect(dot).toHaveClass('bg-sos')
    expect(dot.className).not.toMatch(/animate|pulse|ping/)
  })

  it('shows a four-digit edition when headlines exist', () => {
    stubReducedMotion(true)
    wrap(<EditionLine now={AT} edition={412} />)
    expect(screen.getByTestId('edition-line').textContent).toMatch(
      /^LIVE · [A-Z]{3} \d{2} [A-Z]{3} \d{4} · \d{2}:\d{2} IST · EDITION 0412 · EVERY STATUS RE-VERIFIED ON VIEW$/,
    )
  })

  it('follows the clock, minute by minute', () => {
    vi.useFakeTimers({ now: new Date('2026-12-09T18:44:30Z'), toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    wrap(<EditionLine />)
    expect(screen.getByTestId('edition-line')).toHaveTextContent('00:14 IST')
    act(() => vi.advanceTimersByTime(31_000))
    expect(screen.getByTestId('edition-line')).toHaveTextContent('00:15 IST')
  })

  it('pure helpers: IST conversion and edition padding', () => {
    expect(istParts(new Date('2026-12-31T18:30:00Z'))).toEqual({ day: 'FRI 01 JAN 2027', time: '00:00' })
    expect(formatEdition(7)).toBe('0007')
    expect(formatEdition(undefined)).toBe('—')
    expect(editionOfDay(new Date('2026-12-31T18:30:00Z'))).toBe(1)
    expect(formatClock((16 * 3600 + 39 * 60 + 12) * 1000)).toBe('16:39:12')
    expect(formatClock(26 * 3_600_000)).toBe('1d 02:00:00')
  })
})

describe('Masthead and section labels', () => {
  it('masthead links home and is not a heading', () => {
    wrap(<Masthead />)
    const link = screen.getByRole('link', { name: /SARTHI-112/ })
    expect(link).toHaveAttribute('href', '/')
    expect(screen.queryByRole('heading')).toBeNull()
  })

  it('section labels are numbered 01, 02', () => {
    wrap(<SectionLabel n={2}>Act now</SectionLabel>)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('02Act now')
  })
})

describe('Ticket', () => {
  it('shows the ID, the stamp words, the validity countdown and the QR label', () => {
    stubReducedMotion(true)
    const now = Date.now()
    wrap(
      <Ticket
        id="SR-4F2K-91"
        status="VERIFIED"
        title="Move to higher ground now"
        issuedAt={new Date(now - 3_600_000)}
        expiresAt={new Date(now + 3_600_000)}
        qrValue="https://example.test/c/SR-4F2K-91"
        checks={[{ key: 'AUTHORITY', text: 'Matches bulletin #4' }, { key: 'LATEST', text: 'Cancelled', status: 'REVOKED' }]}
      />,
    )
    const ticket = screen.getByTestId('ticket')
    expect(within(ticket).getByRole('heading', { level: 2 })).toHaveTextContent('Move to higher ground now')
    expect(within(ticket).getByText('SR-4F2K-91')).toBeInTheDocument()
    expect(within(ticket).getByTestId('stamp')).toHaveTextContent('Verified')
    expect(within(ticket).getByTestId('ticket-countdown')).toHaveTextContent(/^Valid for (00:59:5\d|01:00:00)$/)
    expect(within(ticket).getByText('QR code for this card')).toBeInTheDocument()
    expect(ticket).toHaveClass('ticket-mask')
    expect(within(ticket).getByText('ACTION CARD')).toBeInTheDocument()
    expect(within(ticket).getByText('AUTHORITY')).toHaveClass('font-mono', 'text-st-verified')
    expect(within(ticket).getByText('LATEST')).toHaveClass('text-st-revoked')
    const bar = within(ticket).getByTestId('ticket-validity')
    expect(bar).toHaveClass('bg-ink')
    expect(bar.style.width).toMatch(/^(49\.\d+|50)%$/)
  })

  it('says the validity ended once past expiry', () => {
    wrap(<Ticket id="X" status="EXPIRED" title="Old" expiresAt={new Date(Date.now() - 1000)} />)
    expect(screen.getByTestId('ticket-countdown')).toHaveTextContent('Validity ended')
  })
})

describe('Footnotes', () => {
  const notes: Footnote[] = [
    { id: 'q1', kind: 'transcript', title: '"water is up to the knees"' },
    { id: 'g1', kind: 'gps', title: 'Device location', meta: '30.9010 N, 75.8573 E · ±12 m' },
  ]

  it('links each claim to its source and back, and has no axe violations', async () => {
    const { container } = wrap(
      <>
        <p>
          Water is knee deep
          <FootnoteRef noteId="q1" n={footnoteNumber(notes, 'q1')} />
        </p>
        <Footnotes notes={notes} n={3} />
      </>,
    )
    const ref = screen.getByRole('link', { name: 'Evidence 1' })
    expect(ref).toHaveAttribute('href', '#note-q1')
    expect(ref).toHaveAttribute('id', 'ref-q1')
    const section = screen.getByRole('region', { name: '03Evidence' })
    expect(within(section).getByText('Transcript')).toBeInTheDocument()
    expect(within(section).getByText('30.9010 N, 75.8573 E · ±12 m')).toBeInTheDocument()
    expect(within(section).getByRole('link', { name: 'Back to claim 1' })).toHaveAttribute('href', '#ref-q1')
    expect(container.querySelector('#note-g1')).not.toBeNull()
    expect(await axe(container)).toHaveNoViolations()
  })
})

describe('Stories, lead, act links', () => {
  it('lead: 10px status stripe, big stamp, serif headline, mono meta', () => {
    stubReducedMotion(true)
    wrap(<LeadStory status="VERIFIED" headline={SEED_LEAD.headline} dek={SEED_LEAD.body} meta={SEED_LEAD.meta} />)
    const lead = screen.getByTestId('lead-story')
    expect(lead).toHaveClass('border-2', 'border-ink', 'border-l-[10px]', 'border-l-st-verified')
    expect(within(lead).getByRole('heading', { level: 2 })).toHaveClass('font-serif', 'text-lead')
    expect(within(lead).getByTestId('stamp')).toHaveClass('-rotate-6')
    expect(lead).toHaveTextContent('Demo DDMA · Simulated authority')
  })

  it.each([
    ['VERIFIED', 'border-l-st-verified'],
    ['CORROBORATED', 'border-l-st-corroborated'],
    ['UNCONFIRMED', 'border-l-st-unconfirmed'],
    ['SUPERSEDED', 'border-l-st-revoked'],
    ['CONFLICT', 'border-l-st-conflict'],
  ] as const)('%s story carries an 8px %s stripe and its stamp', (status, stripe) => {
    stubReducedMotion(true)
    wrap(<Story status={status} headline="Headline" body="Body" source="Source" />)
    const story = screen.getByTestId('story')
    expect(story).toHaveClass('border-l-8', stripe)
    expect(within(story).getByTestId('stamp')).toHaveAttribute('data-status', status)
  })

  it('superseded story strikes the headline and says what replaced it', () => {
    const s = SEED_STORIES.find((x) => x.superseded)!
    wrap(<Story status={s.status} headline={s.headline} superseded={s.superseded} source={s.source} />)
    const story = screen.getByTestId('story')
    expect(within(story).getByRole('heading', { level: 3 })).toHaveClass('line-through')
    expect(story).toHaveTextContent('Replaced by Relief Centre B · 23:52')
  })

  it('act links: ink panel with the hard offset; primary is inverted', async () => {
    const { container } = wrap(
      <>
        <ActLink primary to="/witness" icon="mic" title="I'm witnessing an emergency" description="Speak, type or photograph it." />
        <ActLink to="/demo" icon="clock" aside="30s" title="Watch an instruction get revoked" />
      </>,
    )
    const [primary, plain] = screen.getAllByTestId('act-link')
    expect(primary).toHaveAttribute('href', '/witness')
    expect(primary).toHaveClass('act-link', 'border-2', 'border-ink', 'bg-ink', 'text-paper')
    expect(plain).toHaveClass('act-link', 'bg-surface')
    expect(primary).toHaveAccessibleName(/^I'm witnessing an emergency/)
    expect(await axe(container)).toHaveNoViolations()
  })

  it('numbers table lists every shipped number as a tel: link, and the principle strip has four parts', () => {
    wrap(
      <>
        <NumbersTable />
        <PrincipleStrip />
      </>,
    )
    const table = screen.getByTestId('numbers-table')
    for (const d of ['112', '100', '101', '108', '1070', '0111078', '1098']) expect(table.querySelector(`a[href="tel:${d}"]`)).not.toBeNull()
    expect(table).toHaveTextContent('Verify locally. No alert does not mean safe.')
    expect(screen.getByTestId('principle-strip').children).toHaveLength(4)
  })
})

describe('Seed headlines are honest', () => {
  it.each(ALL_SEED.map((s) => [s.id, s.visibleText]))('%s carries a visible SIMULATED marker', (_id, text) => {
    expect(text).toMatch(SIMULATED_MARKER)
  })

  it('every rendered seed lead, story and ticker item shows the marker', () => {
    stubReducedMotion(true)
    wrap(
      <>
        <LeadStory status={SEED_LEAD.status} headline={SEED_LEAD.headline} meta={SEED_LEAD.meta} />
        {SEED_STORIES.map((s) => (
          <Story key={s.id} status={s.status} stampLabel={s.stampLabel} headline={s.headline} body={s.body} source={s.source} superseded={s.superseded} />
        ))}
        <Ticker items={SEED_TICKER} />
        <Ticket id={SEED_TICKET.id} status={SEED_TICKET.status} title={SEED_TICKET.title} kicker={SEED_TICKET.kicker} checks={SEED_TICKET.checks} revealId={false} />
      </>,
    )
    for (const el of [...screen.getAllByTestId('story'), screen.getByTestId('lead-story'), screen.getByTestId('ticket')]) {
      expect(el.textContent).toMatch(SIMULATED_MARKER)
    }
    for (const li of screen.getByTestId('ticker-track').querySelectorAll('li')) expect(li.textContent).toMatch(SIMULATED_MARKER)
  })
})

const SHA = 'a'.repeat(32) + '0123456789abcdef'.repeat(2)
const ATTRIBUTION =
  'SARTHI-112 Mesh is built on an open-source BLE mesh messenger (MIT licence), extended during this hackathon to relay and verify SARTHI-112 cards.'

function stubConfig(body: unknown) {
  const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => body }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('Mesh mode', () => {
  it('is hidden when the backend reports no APK', async () => {
    const fetchMock = stubConfig({ android_apk: null })
    wrap(
      <>
        <MeshBlock />
        <MeshLine />
      </>,
    )
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/app-config', {}))
    await act(async () => {})
    expect(screen.queryByTestId('mesh-block')).toBeNull()
    expect(screen.queryByTestId('mesh-line')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('is hidden when the config is malformed or unreachable', async () => {
    stubConfig({ android_apk: { url: 'javascript:alert(1)', sha256: SHA } })
    wrap(<MeshBlock />)
    await act(async () => {})
    expect(screen.queryByTestId('mesh-block')).toBeNull()
    resetAppConfigCache()
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
    wrap(<MeshBlock />)
    await act(async () => {})
    expect(screen.queryByTestId('mesh-block')).toBeNull()
  })

  it('shows the panel, true steps, download link, labels, full SHA-256 and the attribution when configured', async () => {
    stubConfig({ android_apk: { url: 'https://example.test/sarthi.apk', sha256: SHA } })
    const { container } = wrap(<MeshBlock />)
    const block = await screen.findByTestId('mesh-block')
    expect(block).toHaveClass('bg-mesh', 'border-2', 'border-ink', 'shadow-offset-corr')
    expect(within(block).getByRole('heading', { name: 'Pass verified cards phone-to-phone over Bluetooth' })).toBeInTheDocument()
    expect(block).toHaveTextContent('No internet? Mesh mode')
    const steps = within(block).getAllByRole('listitem').map((li) => li.textContent)
    expect(steps).toEqual([
      'Open a card here and show its QR or copy its link.',
      'Scan or paste it in the SARTHI-112 Android app.',
      'Nearby SARTHI-112 phones relay it over Bluetooth; expired cards are dropped automatically.',
    ])
    expect(block.textContent).not.toMatch(/signature|signed|forged/i)
    const dl = within(block).getByRole('link', { name: 'Download Android app (APK)' })
    expect(dl).toHaveAttribute('href', 'https://example.test/sarthi.apk')
    expect(dl).toHaveAttribute('rel', 'noopener')
    expect(block).toHaveTextContent('Android only · Experimental · unaudited')
    expect(within(block).getByTestId('mesh-sha')).toHaveTextContent(`SHA-256: ${SHA}`)
    expect(within(block).getByText(ATTRIBUTION)).toBeInTheDocument()
    expect(await axe(container)).toHaveNoViolations()
  })

  it('compact line for card pages carries the link, labels, SHA and attribution', async () => {
    const { container } = wrap(<MeshLine apk={{ url: 'https://example.test/sarthi.apk', sha256: SHA }} />)
    const line = screen.getByTestId('mesh-line')
    expect(line).toHaveTextContent('Get the SARTHI-112 Android app: works without internet over Bluetooth')
    expect(within(line).getByRole('link', { name: 'Download APK' })).toHaveAttribute('rel', 'noopener')
    expect(line).toHaveTextContent('Android only · Experimental · unaudited')
    expect(line).toHaveTextContent(`SHA-256: ${SHA}`)
    expect(line).toHaveTextContent(ATTRIBUTION)
    expect(await axe(container)).toHaveNoViolations()
  })

  it('an explicit null hides it without a request', () => {
    const fetchMock = stubConfig({ android_apk: { url: 'https://example.test/a.apk', sha256: SHA } })
    wrap(<MeshBlock apk={null} />)
    expect(screen.queryByTestId('mesh-block')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Kill list', () => {
  const dir = resolve(process.cwd(), 'src/components/bulletin')
  const sources = readdirSync(dir)
    .filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'))
    .map((f) => [f, readFileSync(join(dir, f), 'utf8')] as const)

  it('no soft shadows, blur, gradients or large radii in bulletin components', () => {
    for (const [f, src] of sources) {
      expect(src, f).not.toMatch(/\bshadow-(sm|md|lg|xl|2xl|inner)\b|\bblur-|backdrop-|bg-(linear|radial|conic|gradient)-|\brounded-(xl|2xl|3xl|lg|md)\b/)
    }
  })

  it('the live dot is the only circle', () => {
    const circles = sources.filter(([, src]) => /\brounded-full\b/.test(src)).map(([f]) => f)
    expect(circles).toEqual(['EditionLine.tsx'])
  })
})

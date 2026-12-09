import { render, renderHook, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { axe } from 'vitest-axe'
import { EvidenceGraph } from '@/components/EvidenceGraph'
import HeroDemo from '@/components/HeroDemo'
import { StepList } from '@/components/Motion'
import { I18nProvider } from '@/lib/i18n'
import { prefersReducedMotion, REDUCED_MOTION_QUERY, useReducedMotion } from '@/lib/motion'
import { CardBody } from '@/pages/CardPage'
import { cancelledCard, makeCard } from './fixtures'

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

const wrap = (ui: ReactNode) => render(<I18nProvider>{ui}</I18nProvider>)
const STATE_TEXT = { done: 'done', now: 'in progress', wait: 'waiting' }

afterEach(() => vi.unstubAllGlobals())

describe('useReducedMotion', () => {
  it('follows the media query and defaults to motion without matchMedia', () => {
    expect(prefersReducedMotion()).toBe(false)
    stubReducedMotion(true)
    expect(renderHook(() => useReducedMotion()).result.current).toBe(true)
    stubReducedMotion(false)
    expect(renderHook(() => useReducedMotion()).result.current).toBe(false)
  })

  it('renders a static, fully drawn fallback under reduced motion', () => {
    stubReducedMotion(true)
    const { container } = wrap(
      <>
        <StepList testId="steps" labels={['One', 'Two', 'Three']} stateText={STATE_TEXT} active={2} />
        <EvidenceGraph history={cancelledCard().official!.history} />
        <HeroDemo />
      </>,
    )
    // No keyframe class anywhere: nothing waits on an animation to show its final state.
    for (const cls of ['draw-stroke', 'step-spin', 'chip-drift', 'graph-pulse', 'graph-node-in', 'hero-fade']) {
      expect(container.querySelector(`.${cls}`)).toBeNull()
    }
    expect(screen.getByTestId('evidence-graph')).toHaveAttribute('data-motion', 'static')
    expect(screen.getByTestId('hero-demo')).toHaveAttribute('data-motion', 'static')
    // The count shows its final value at once.
    expect(screen.getByTestId('hero-demo')).toHaveTextContent('4 / 4')
  })

  it('animates when motion is allowed', () => {
    stubReducedMotion(false)
    const { container } = wrap(<StepList testId="steps" labels={['One', 'Two']} stateText={STATE_TEXT} active={1} />)
    expect(container.querySelector('.draw-stroke')).not.toBeNull()
    expect(container.querySelector('.step-spin')).not.toBeNull()
  })
})

describe('StepList', () => {
  it('keeps the live region and states every step as text', () => {
    wrap(<StepList testId="steps" labels={['Read', 'Check', 'Decide']} stateText={STATE_TEXT} active={1} />)
    const list = screen.getByTestId('steps')
    expect(list).toHaveAttribute('aria-live', 'polite')
    const items = within(list).getAllByRole('listitem')
    expect(items.map((li) => li.dataset.state)).toEqual(['done', 'now', 'wait'])
    expect(items[0]).toHaveTextContent('(done)')
    expect(items[1]).toHaveTextContent('(in progress)')
    expect(items[2]).toHaveTextContent('(waiting)')
  })
})

describe('Evidence history', () => {
  it('defaults to the list; graph view adds an aria-hidden graph and the list stays visible', async () => {
    const { container } = wrap(<CardBody card={cancelledCard()} changedAt={null} />)
    const listBtn = screen.getByRole('button', { name: 'List' })
    const graphBtn = screen.getByRole('button', { name: 'Graph' })
    expect(listBtn).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('history')).toBeVisible()

    await userEvent.click(graphBtn)
    expect(graphBtn).toHaveAttribute('aria-pressed', 'true')
    const graph = screen.getByTestId('evidence-graph')
    expect(graph).toHaveAttribute('aria-hidden', 'true')
    expect(graph.parentElement).toHaveAttribute('data-view', 'graph')
    expect(screen.getByTestId('history')).toBeVisible()
    expect(within(screen.getByTestId('history')).getAllByRole('listitem')).toHaveLength(2)
    expect(await axe(container)).toHaveNoViolations()
  })

  it('draws a newly arrived message in with a pulse along its edge', () => {
    stubReducedMotion(false)
    const active = makeCard().official!.history
    const { rerender } = wrap(<EvidenceGraph history={active} />)
    expect(screen.queryByTestId('graph-pulse')).toBeNull()
    rerender(
      <I18nProvider>
        <EvidenceGraph history={cancelledCard().official!.history} />
      </I18nProvider>,
    )
    expect(screen.getByTestId('graph-pulse')).toBeInTheDocument()
    expect(screen.getByTestId('evidence-graph').querySelectorAll('[data-new]')).toHaveLength(1)
  })
})

describe('Revocation moment', () => {
  it('slams the stamp in when polling sees CANCELLED, and swaps the headline', () => {
    stubReducedMotion(false)
    const { rerender } = wrap(<CardBody card={makeCard()} changedAt={null} />)
    expect(screen.getByTestId('verdict-stamp')).not.toHaveClass('stamp-slam')
    expect(screen.queryByTestId('cancelled-overlay')).toBeNull()

    rerender(
      <I18nProvider>
        <CardBody card={cancelledCard()} changedAt={Date.now()} />
      </I18nProvider>,
    )
    const stamp = screen.getByTestId('verdict-stamp')
    expect(stamp).toHaveTextContent('Cancelled')
    expect(stamp).toHaveClass('stamp-slam')
    expect(screen.getByTestId('cancelled-overlay')).toHaveClass('stamp-slam')
    expect(screen.getByTestId('official-headline')).toHaveClass('headline-swap')
    expect(screen.getByTestId('official-headline')).toHaveTextContent('Cancelled: Flood warning')
  })

  it('shows the stamp without motion under reduced motion', () => {
    stubReducedMotion(true)
    const { rerender } = wrap(<CardBody card={makeCard()} changedAt={null} />)
    rerender(
      <I18nProvider>
        <CardBody card={cancelledCard()} changedAt={Date.now()} />
      </I18nProvider>,
    )
    expect(screen.getByTestId('verdict-stamp')).not.toHaveClass('stamp-slam')
    expect(screen.getByTestId('cancelled-overlay')).toBeInTheDocument()
    expect(screen.getByTestId('official-headline')).not.toHaveClass('headline-swap')
  })
})

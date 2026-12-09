import type { ReactNode } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { Call112 } from '@/components/bulletin/Call112'
import { Masthead } from '@/components/bulletin/Masthead'
import { PaperTexture } from '@/components/bulletin/PaperTexture'
import { PrincipleStrip } from '@/components/bulletin/PrincipleStrip'
import { Ticker, type TickerItem } from '@/components/bulletin/Ticker'
import { UtilBar } from '@/components/bulletin/UtilBar'
import { Toast } from '@/components/bulletin/Toast'
import { changeMessage, HeadlinesContext, tickerFrom } from '@/components/home/liveHeadlines'
import { SEED_TICKER } from '@/data/seedHeadlines'
import { useI18n } from '@/lib/i18n'
import { useHeadlines } from '@/lib/useHeadlines'

export { Call112, type Call112Props } from '@/components/bulletin/Call112'

export type ShellProps = {
  children: ReactNode
  /** full: the Home broadsheet masthead. compact (default): one-line masthead for every other page. */
  masthead?: 'full' | 'compact'
  /** Headlines for the ticker under the masthead. Empty: no ticker. */
  ticker?: readonly TickerItem[]
  /** Edition number for the edition line. Undefined: the day's issue number. */
  edition?: number | null
}

/**
 * Page chrome from design/home-reference.html: skip link, util bar (nav, language, Call 112),
 * masthead, optional ticker, the page in a 1240px column, principle strip, mono footer and, under
 * 900px, the sticky bottom bar with Call 112 and Report. Also used by the router error page.
 */
export function Shell({ children, masthead = 'compact', ticker = [], edition }: ShellProps) {
  const { t } = useI18n()
  return (
    <>
      <PaperTexture />
      <a href="#main" className="skip-link">
        {t('skip')}
      </a>
      <header>
        <UtilBar />
        <Masthead variant={masthead} edition={edition} />
        <Ticker items={ticker} />
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-[1240px] px-6 pb-12 pt-5 outline-none desk:pt-8">
        {children}
      </main>
      <div className="mx-auto max-w-[1240px] px-6">
        <PrincipleStrip />
        <footer className="mobile-bar-spacer pb-24 pt-6 font-mono text-xs uppercase tracking-[0.04em] text-muted">
          <p>{t('footerLine')}</p>
          <p className="mt-1">{t('notDispatch')}</p>
        </footer>
      </div>
      {/* Under 900px: Call 112 always under the thumb. Static bar, nothing in it moves. */}
      <nav
        aria-label={t('emergencyActions')}
        data-testid="mobile-action-bar"
        className="sticky-mobile-actions fixed inset-x-0 bottom-0 z-50 flex gap-2.5 border-t border-ink bg-paper px-3 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom))] desk:hidden"
      >
        <Call112 testId="call-112-bar" className="w-full flex-[1.4]" />
        <Link
          to="/witness"
          aria-label={t('reportLabel')}
          className="inline-flex min-h-14 flex-1 items-center justify-center rounded-[2px] border border-ink bg-paper text-lg font-semibold text-ink no-underline"
        >
          {t('report')}
        </Link>
      </nav>
    </>
  )
}

export type LayoutProps = Omit<ShellProps, 'children'>

/**
 * Router layout. Home ("/") gets the full masthead and the ticker (seed headlines, each marked
 * simulated, until phase 2 serves /api/headlines); every other page the compact masthead.
 */
export function Layout(props: LayoutProps) {
  const { pathname } = useLocation()
  const home = pathname === '/'
  if (home && props.ticker === undefined) return <LiveHome {...props} />
  return (
    <Shell masthead={props.masthead ?? (home ? 'full' : 'compact')} ticker={props.ticker ?? []} edition={props.edition}>
      <Outlet />
    </Shell>
  )
}

/**
 * Home with the live bulletin: polls /api/headlines and shares it with the page (context), the ticker
 * and the edition line. Until the first good response (or if it never comes) the simulated seed shows.
 * New verified items are announced politely; a seen VERIFIED item turning SUPERSEDED or REVOKED shows
 * the status toast.
 */
function LiveHome(props: LayoutProps) {
  const live = useHeadlines()
  const { data, change, dismissChange, announcement } = live
  return (
    <HeadlinesContext.Provider value={live}>
      <Shell masthead={props.masthead ?? 'full'} ticker={data ? tickerFrom(data) : SEED_TICKER} edition={props.edition ?? data?.edition}>
        <Outlet />
        <output aria-live="polite" data-testid="headlines-announcer" className="sr-only">
          {announcement}
        </output>
        {change && (
          <Toast key={change.key} at={change.at} message={changeMessage(change.title, change.status, change.replacedBy)} onClose={dismissChange} />
        )}
      </Shell>
    </HeadlinesContext.Provider>
  )
}

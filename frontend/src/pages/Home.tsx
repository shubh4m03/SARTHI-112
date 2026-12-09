import { HomeActNow } from '@/components/home/HomeActNow'
import { HomeFeed } from '@/components/home/HomeFeed'
import { EarlierToday } from '@/components/home/EarlierToday'
import { HowItWorks } from '@/components/home/HowItWorks'
import { useHomeStrings } from '@/components/home/homeStrings'
import { feedFrom, useLiveHeadlines } from '@/components/home/liveHeadlines'
import { SEED_LEAD, SEED_STORIES, type BulletinHeadline } from '@/data/seedHeadlines'
import type { AndroidApk } from '@/lib/api'

/** The seed bulletin from design/home-reference.html: every item visibly marked simulated. */
export const SEED_FEED: readonly BulletinHeadline[] = [SEED_LEAD, ...SEED_STORIES]

export type HomeProps = {
  /**
   * Bulletin headlines, lead first. Default: the simulated seed headlines until phase 2 serves
   * /api/headlines. An empty list shows the "No alert does not mean safe" empty state.
   */
  headlines?: readonly BulletinHeadline[]
  /** Mesh block APK: omit to read /api/app-config, null to hide (tests, previews). */
  apk?: AndroidApk | null
}

/**
 * Home: the reference front page. The page h1 is the positioning line (the masthead title is a link,
 * not a heading), set as a strapline under the masthead. Then the 12-column grid: lead and 2x2
 * stories, "04 How a living card works" (with the example card) and "05 Earlier today" on the left 8;
 * Act now, mesh mode and the numbers on the right 4, sticky from 1024px. Under 900px both columns
 * dissolve into one flex column ordered: lead and stories, Act now, mesh, how it works, numbers,
 * earlier today. The shell adds the principle strip, footer and the Call 112 bar.
 */
export default function Home({ headlines, apk }: HomeProps) {
  const { h } = useHomeStrings()
  const live = useLiveHeadlines()
  // Explicit headlines (tests, previews) win; then the live feed; the simulated seed until it arrives.
  const feed = headlines ?? (live?.data ? feedFrom(live.data) : SEED_FEED)
  const earlier = headlines === undefined ? (live?.data?.earlier ?? []) : []
  return (
    <>
      <div className="mb-6 border-b border-rule pb-5 text-center desk:mb-8">
        <h1 id="home-title" className="font-serif text-[clamp(1.6rem,3vw,2.25rem)] font-normal leading-[1.1] tracking-[-0.01em] text-ink">
          {h.positioning}
        </h1>
        <p className="mx-auto mt-2 max-w-[70ch] text-[0.9375rem] text-muted">{h.subline}</p>
      </div>
      <div className="flex flex-col desk:grid desk:grid-cols-12 desk:items-start desk:gap-x-8">
        <div data-testid="home-main" className="contents desk:col-span-8 desk:block">
          <div className="order-1">
            <HomeFeed headlines={feed} />
          </div>
          <HowItWorks className="order-5 mt-8" />
          <EarlierToday items={earlier} className="order-7 mt-8" />
        </div>
        <HomeActNow apk={apk} />
      </div>
    </>
  )
}

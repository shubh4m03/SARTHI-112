import { useId } from 'react'
import { Link } from 'react-router-dom'
import { LeadStory } from '@/components/bulletin/LeadStory'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { StampGlyph, statusStripe } from '@/components/bulletin/Stamp'
import { Story } from '@/components/bulletin/Story'
import type { BulletinHeadline } from '@/data/seedHeadlines'
import { useHomeStrings } from './homeStrings'

// Headline copy is English (seed data now, authority text in phase 2): mark it so screen readers
// switch voice when the interface is in Hindi or Punjabi.
const en = (text: string) => <span lang="en">{text}</span>

// Local fix: Story builds its heading class with cn(), and tailwind-merge drops text-story as a
// "colour" clashing with text-ink, so the headline falls back to 16px. Re-apply the reference
// 1.75rem / 1.08 from the article. Remove once Story keeps text-story (see report).
const STORY_HEADLINE = '[&_h3]:text-[1.75rem] [&_h3]:leading-[1.08]'

function OpenCard({ to }: { to: string }) {
  return (
    <Link to={to} className="mt-3 inline-block font-mono text-xs uppercase tracking-[0.08em] text-ink underline">
      Open card →
    </Link>
  )
}

/**
 * "01 Lead · Official": the reference lead story (10px status stripe, big -6deg stamp) over a 2x2
 * grid of secondary stories (8px stripes; superseded ones struck through with "Replaced by").
 * An empty feed shows the exact "No alert does not mean safe" line instead.
 */
export function HomeFeed({ headlines }: { headlines: readonly BulletinHeadline[] }) {
  const { h } = useHomeStrings()
  const headingId = useId()
  const labelId = useId()
  const [lead, ...rest] = headlines
  return (
    <section aria-labelledby={lead ? headingId : labelId} data-testid="bulletin">
      <SectionLabel n={1} as="p" id={labelId}>
        {lead ? h.lead : h.bulletin}
      </SectionLabel>
      {lead ? (
        <>
          <LeadStory
            status={lead.status}
            stampLabel={lead.stampLabel}
            headingId={headingId}
            headline={lead.href ? <Link to={lead.href}>{en(lead.headline)}</Link> : en(lead.headline)}
            dek={lead.body ? en(lead.body) : undefined}
            meta={lead.meta?.map(en)}
          >
            {lead.cardHref && <OpenCard to={lead.cardHref} />}
          </LeadStory>
          {rest.length > 0 && (
            <div className="mt-5 grid gap-4 desk:grid-cols-2">
              {rest.map((s) => (
                <Story
                  key={s.id}
                  status={s.status}
                  stampLabel={s.stampLabel}
                  headline={en(s.headline)}
                  href={s.href}
                  body={s.body ? en(s.body) : undefined}
                  source={s.source ? en(s.source) : undefined}
                  superseded={s.superseded ? { by: en(s.superseded.by), at: s.superseded.at } : undefined}
                  className={STORY_HEADLINE}
                >
                  {s.cardHref && <OpenCard to={s.cardHref} />}
                </Story>
              ))}
            </div>
          )}
        </>
      ) : (
        <p
          data-testid="bulletin-empty"
          // Plain concatenation, not cn(): tailwind-merge reads text-dek as a colour and drops it.
          className={`flex items-start gap-3 rounded-[2px] border-2 border-l-[10px] border-ink bg-surface px-6 py-5 text-dek text-ink ${statusStripe('NEEDS_REVIEW')}`}
        >
          <StampGlyph status="NEEDS_REVIEW" className="mt-1 size-5 shrink-0 text-st-unconfirmed" />
          <span>{h.empty}</span>
        </p>
      )}
    </section>
  )
}

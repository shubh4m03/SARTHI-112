import { useState } from 'react'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { Ticket } from '@/components/bulletin/Ticket'
import { SEED_TICKET, seedTicketWindow } from '@/data/seedHeadlines'
import { useHomeStrings } from './homeStrings'

// The seed kicker ("ACTION CARD · EXAMPLE, SIMULATED") wraps next to the ID in a narrow card;
// this keeps the reference single line and the visible simulated marker.
const TICKET_KICKER = 'ACTION CARD · SIMULATED'

/**
 * "04 How a living card works": three ruled, numbered steps beside the example action card
 * (simulated), so the main column carries the explanation the sidebar used to hold.
 */
export function HowItWorks({ className }: { className?: string }) {
  const { h } = useHomeStrings()
  // Anchored once per visit so the example clock counts down like the reference.
  const [validity] = useState(() => seedTicketWindow())
  const steps = [h.how1, h.how2, h.how3]
  return (
    <section aria-labelledby="home-how" data-testid="how-it-works" className={className}>
      <SectionLabel n={4} id="home-how">
        {h.how}
      </SectionLabel>
      <div className="grid gap-6 desk:grid-cols-2 desk:items-start desk:gap-8">
        <ol className="border-b border-rule" data-testid="how-steps">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-4 border-t border-rule py-3.5 text-[0.9375rem] text-body">
              <span aria-hidden="true" className="font-serif text-[1.75rem] leading-none text-ink">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        <Ticket
          id={SEED_TICKET.id}
          status={SEED_TICKET.status}
          kicker={TICKET_KICKER}
          title={<span lang="en">{SEED_TICKET.title}</span>}
          checks={SEED_TICKET.checks.map((c) => ({ ...c, text: <span lang="en">{c.text}</span> }))}
          issuedAt={validity.issuedAt}
          expiresAt={validity.expiresAt}
          label={h.exampleCard}
          headingLevel={3}
        />
      </div>
    </section>
  )
}

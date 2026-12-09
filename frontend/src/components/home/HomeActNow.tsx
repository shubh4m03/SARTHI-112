import { useState } from 'react'
import { ActLink } from '@/components/bulletin/ActLink'
import { MeshBlock } from '@/components/bulletin/MeshBlock'
import { NumbersTable } from '@/components/bulletin/NumbersTable'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { Ticket } from '@/components/bulletin/Ticket'
import { SEED_TICKET, seedTicketWindow } from '@/data/seedHeadlines'
import type { AndroidApk } from '@/lib/api'
import { useHomeStrings } from './homeStrings'
import { FEATURES } from '@/lib/features'

// The seed kicker ("ACTION CARD · EXAMPLE, SIMULATED") wraps next to the ID in a 4-column card;
// this keeps the reference single line and the visible simulated marker.
const TICKET_KICKER = 'ACTION CARD · SIMULATED'

export type HomeActNowProps = {
  /** Passed to MeshBlock: omit to read /api/app-config, null to hide. */
  apk?: AndroidApk | null
}

/**
 * The reference right column: "02 Act now" (three Act-now links, witness inverted), the mesh block
 * (only when an APK is configured), the example action card (simulated) and "03 Emergency numbers".
 */
export function HomeActNow({ apk }: HomeActNowProps) {
  const { h } = useHomeStrings()
  // Anchored once per visit so the example clock counts down like the reference.
  const [validity] = useState(() => seedTicketWindow())
  return (
    <div className="mt-8 desk:col-span-4 desk:mt-0">
      <section aria-labelledby="home-act-now" data-testid="act-now">
        <SectionLabel n={2} id="home-act-now">
          {h.actNow}
        </SectionLabel>
        <ActLink to="/witness" primary icon="mic" title={h.witness} description={h.witnessNote} />
        <ActLink to="/check" icon="message" title={h.check} description={h.checkNote} />
        {FEATURES.demo && (
          <ActLink to="/demo" icon="clock" aside="30s" title={h.demo} description={h.demoNote} />
        )}
      </section>
      <MeshBlock apk={apk} headingLevel={3} />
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
        className="my-[22px]"
      />
      <NumbersTable n={3} />
    </div>
  )
}

import { ActLink } from '@/components/bulletin/ActLink'
import { MeshBlock } from '@/components/bulletin/MeshBlock'
import { NumbersTable } from '@/components/bulletin/NumbersTable'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import type { AndroidApk } from '@/lib/api'
import { useHomeStrings } from './homeStrings'
import { FEATURES } from '@/lib/features'

export type HomeActNowProps = {
  /** Passed to MeshBlock: omit to read /api/app-config, null to hide. */
  apk?: AndroidApk | null
}

/**
 * The reference right column: "02 Act now" (three Act-now links, witness inverted), the mesh block
 * (only when an APK is configured) and "03 Emergency numbers". From 1024px it is sticky and scrolls
 * on its own, so it never outruns the main column. Below desk it dissolves (display: contents) and
 * its blocks take their place in the single-column order set by the flex `order` classes.
 */
export function HomeActNow({ apk }: HomeActNowProps) {
  const { h } = useHomeStrings()
  return (
    <div
      data-testid="home-sidebar"
      className="contents desk:col-span-4 desk:block min-[1024px]:sticky min-[1024px]:top-4 min-[1024px]:max-h-[calc(100vh-32px)] min-[1024px]:self-start min-[1024px]:overflow-auto"
    >
      <section aria-labelledby="home-act-now" data-testid="act-now" className="order-2 mt-8 desk:mt-0">
        <SectionLabel n={2} id="home-act-now">
          {h.actNow}
        </SectionLabel>
        <ActLink to="/witness" primary icon="mic" title={h.witness} description={h.witnessNote} />
        <ActLink to="/check" icon="message" title={h.check} description={h.checkNote} />
        {FEATURES.demo && (
          <ActLink to="/demo" icon="clock" aside="30s" title={h.demo} description={h.demoNote} />
        )}
      </section>
      <div className="order-3">
        <MeshBlock apk={apk} headingLevel={3} />
      </div>
      <div className="order-6 mt-8 desk:mt-[22px]">
        <NumbersTable n={3} />
      </div>
    </div>
  )
}

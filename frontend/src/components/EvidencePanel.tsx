import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AiMetaLine } from '@/components/AiMeta'
import { statusStripe } from '@/components/bulletin/Stamp'
import { StatusBadge } from '@/components/Status'
import { checkStamp } from '@/components/witness/ui'
import type { AiMeta, Detection, VerificationCheck } from '@/lib/api'
import { toRect } from '@/lib/boxes'
import { cn } from '@/lib/utils'
import { fieldLabel, useW } from '@/lib/witnessStrings'

/** Split text around the first case-insensitive occurrence of quote. */
export function highlight(text: string, quote: string): [string, string, string] | null {
  const i = text.toLocaleLowerCase().indexOf(quote.toLocaleLowerCase())
  if (!quote || i < 0) return null
  return [text.slice(0, i), text.slice(i, i + quote.length), text.slice(i + quote.length)]
}

function PhotoBoxes({ url, boxes, alt }: { url: string; boxes: Detection[]; alt: string }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  return (
    <div className="relative max-w-md">
      <img
        src={url}
        alt={alt}
        className="block w-full rounded-[2px] border-2 border-ink"
        onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
      />
      {size && (
        <svg
          viewBox={`0 0 ${size.w} ${size.h}`}
          className="pointer-events-none absolute inset-0 h-full w-full"
          role="img"
          aria-label={boxes.map((b) => b.label).join(', ')}
        >
          {boxes.map((b, i) => {
            const r = toRect(b.box_2d, size.w, size.h)
            if (!r) return null
            return (
              // Dark keyline under a light box: readable over any photo.
              <g key={i}>
                <rect {...r} fill="none" stroke="#14161a" strokeWidth={Math.max(5, size.w / 120)} />
                <rect {...r} fill="none" stroke="#f3f0e8" strokeWidth={Math.max(2, size.w / 300)}>
                  <title>{b.label}</title>
                </rect>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}

/** Evidence for one field: quote in the transcript, photo boxes, GPS distance, sources. */
export function EvidencePanel({
  check,
  transcript,
  photoUrl,
  detections,
  ai = null,
  onClose,
}: {
  check: VerificationCheck
  transcript: string
  photoUrl: string | null
  detections: Detection[]
  /** Who read the report (model and prompt version), or that it is a recorded sample. */
  ai?: AiMeta | null
  onClose: () => void
}) {
  const { w, wk } = useW()
  const ref = useRef<HTMLElement>(null)
  // The element that opened the panel (the row button). Focus returns there on close.
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement && !ref.current?.contains(active)) opener.current = active
    ref.current?.focus()
  }, [check.field])
  function close() {
    const target = opener.current
    onClose()
    if (target?.isConnected) target.focus()
  }
  const ev = check.evidence
  const quote = typeof ev.quote === 'string' ? ev.quote : null
  const parts = quote ? highlight(transcript, quote) : null
  const boxIdx = Array.isArray(ev.boxes) ? (ev.boxes as number[]) : []
  const boxes = boxIdx.map((i) => detections[i]).filter(Boolean)
  // People-count rows: show every box that supports the count.
  const peopleBoxes = check.field === 'people_involved' ? detections.filter((d) => d.supports === 'people_involved') : []
  const shownBoxes = boxes.length ? boxes : peopleBoxes
  const gps = ev.gps as { accuracy_m?: number | null } | null | undefined

  return (
    <section
      id="evidence-panel"
      ref={ref}
      tabIndex={-1}
      aria-labelledby="evidence-h"
      className={cn(
        'grid gap-3 rounded-[2px] border-2 border-l-8 border-ink bg-surface p-[18px] outline-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus',
        statusStripe(checkStamp(check.status)),
      )}
    >
      <div className="flex items-start justify-between gap-2 border-b border-rule pb-3">
        <h3 id="evidence-h" className="grid gap-1">
          <span className="label-caps text-muted">{w('evidence')}</span>
          <span className="font-serif text-story font-normal text-ink">{fieldLabel(check.field, wk)}</span>
        </h3>
        <button
          type="button"
          onClick={close}
          aria-label={w('close')}
          className="grid size-12 shrink-0 place-items-center rounded-[2px] border-2 border-ink hover:bg-paper-deep"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      <div>
        <StatusBadge status={check.status} />
      </div>
      <p>
        <span className="label-caps mr-2 text-muted">{w('reason')}</span>
        <span lang="en">{check.reason}</span>
      </p>
      {quote && (
        <div className="grid gap-1">
          <p className="label-caps text-muted">{w('yourWords')}</p>
          {parts ? (
            <blockquote data-testid="quote-in-transcript" className="border-l-2 border-ink pl-3 font-serif text-xl leading-snug text-ink">
              {parts[0]}
              <mark className="bg-seal-bright px-0.5 text-[#14161a]">{parts[1]}</mark>
              {parts[2]}
            </blockquote>
          ) : (
            <p className="font-serif text-xl italic">
              “{quote}” — {w('quoteNotFound')}
            </p>
          )}
        </div>
      )}
      {photoUrl && shownBoxes.length > 0 && (
        <div className="grid gap-1">
          <p className="label-caps text-muted">{w('photoEvidence')}</p>
          <PhotoBoxes url={photoUrl} boxes={shownBoxes} alt={w('photoAlt')} />
        </div>
      )}
      {typeof ev.distance_m === 'number' && (
        <p>
          <span className="label-caps mr-2 text-muted">{w('distance')}</span>
          <span className="font-mono">{(ev.distance_m / 1000).toFixed(1)} km</span>
        </p>
      )}
      {gps && typeof gps.accuracy_m === 'number' && (
        <p>
          <span className="label-caps mr-2 text-muted">{w('gpsAccuracy')}</span>
          <span className="font-mono">±{Math.round(gps.accuracy_m)} m</span>
        </p>
      )}
      {check.sources.length > 0 && (
        <p>
          <span className="label-caps mr-2 text-muted">{w('sources')}</span>
          {check.sources.map((s) => wk(`source_${s}`, s)).join(', ')}
        </p>
      )}
      <AiMetaLine ai={ai} />
    </section>
  )
}

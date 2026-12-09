import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AiMetaLine } from '@/components/AiMeta'
import { StatusBadge } from '@/components/Status'
import type { AiMeta, Detection, VerificationCheck } from '@/lib/api'
import { toRect } from '@/lib/boxes'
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
        className="block w-full rounded-lg"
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
              <rect key={i} {...r} fill="none" stroke="#e8b04b" strokeWidth={Math.max(3, size.w / 200)}>
                <title>{b.label}</title>
              </rect>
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
      className="grid gap-3 rounded-xl border-2 border-seal bg-surface p-4 outline-none"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 id="evidence-h" className="font-serif text-lg font-semibold">
          {w('evidence')}: {fieldLabel(check.field, wk)}
        </h3>
        <button
          type="button"
          onClick={close}
          aria-label={w('close')}
          className="grid size-12 shrink-0 place-items-center rounded-lg border border-line"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      <StatusBadge status={check.status} />
      <p>
        <span className="font-semibold">{w('reason')}: </span>
        <span lang="en">{check.reason}</span>
      </p>
      {quote && (
        <div className="grid gap-1">
          <p className="font-semibold">{w('yourWords')}</p>
          {parts ? (
            <p data-testid="quote-in-transcript">
              {parts[0]}
              <mark className="rounded bg-seal-bright px-0.5 text-[#14213d]">{parts[1]}</mark>
              {parts[2]}
            </p>
          ) : (
            <p>
              “{quote}” — {w('quoteNotFound')}
            </p>
          )}
        </div>
      )}
      {photoUrl && shownBoxes.length > 0 && (
        <div className="grid gap-1">
          <p className="font-semibold">{w('photoEvidence')}</p>
          <PhotoBoxes url={photoUrl} boxes={shownBoxes} alt={w('photoAlt')} />
        </div>
      )}
      {typeof ev.distance_m === 'number' && (
        <p>
          <span className="font-semibold">{w('distance')}: </span>
          {(ev.distance_m / 1000).toFixed(1)} km
        </p>
      )}
      {gps && typeof gps.accuracy_m === 'number' && (
        <p>
          <span className="font-semibold">{w('gpsAccuracy')}: </span>±{Math.round(gps.accuracy_m)} m
        </p>
      )}
      {check.sources.length > 0 && (
        <p>
          <span className="font-semibold">{w('sources')}: </span>
          {check.sources.map((s) => wk(`source_${s}`, s)).join(', ')}
        </p>
      )}
      <AiMetaLine ai={ai} />
    </section>
  )
}

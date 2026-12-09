import { Trash2 } from 'lucide-react'
import type { MutableRefObject, Ref } from 'react'
import { Button } from '@/components/ui/button'
import type { Draft } from '@/lib/queue'
import { useW, type WKey } from '@/lib/witnessStrings'
import { clip, formatClock } from './helpers'

/** Queue notice plus the drafts saved on this phone, set as a ruled "waiting to send" column. */
export function DraftQueue({
  note,
  sentCount,
  onViewSent,
  drafts,
  headingRef,
  deleteRefs,
  onDelete,
}: {
  note: WKey | null
  sentCount: number
  onViewSent: () => void
  drafts: Draft[]
  headingRef: Ref<HTMLHeadingElement>
  deleteRefs: MutableRefObject<Map<string, HTMLButtonElement>>
  onDelete: (id: string) => void
}) {
  const { w } = useW()
  return (
    <>
      <div className="grid gap-2">
        <output className="block" aria-live="polite" data-testid="queue-note">
          {note === 'queueReady' && sentCount === 0 ? '' : note ? w(note) : ''}
        </output>
        {sentCount > 0 && (
          <Button variant="outline" className="justify-self-start border-2 bg-surface" onClick={onViewSent}>
            {w('viewResult')}
          </Button>
        )}
      </div>

      {drafts.length > 0 && (
        <section
          aria-labelledby="queue-h"
          className="grid gap-2 rounded-[2px] border-2 border-ink border-l-8 border-l-st-unconfirmed bg-surface p-[18px]"
        >
          <h2 id="queue-h" ref={headingRef} tabIndex={-1} className="label-caps flex items-baseline gap-2.5 text-muted outline-none">
            <span className="text-ink">{String(drafts.length).padStart(2, '0')}</span>
            <span>{w('queueHeading')}</span>
          </h2>
          <p className="text-[15px] text-body">{w('queueHelp')}</p>
          <ul className="grid border-t border-ink" data-testid="draft-list">
            {drafts.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 border-b border-rule py-2">
                <span id={`draft-${d.id}`} className="min-w-0 flex-1 break-words">
                  <span className="font-mono text-xs uppercase tracking-[0.04em] text-muted">
                    {w('capturedAt')} {formatClock(new Date(d.capturedAt))}:
                  </span>{' '}
                  {clip(d.text, 80)}
                </span>
                <Button
                  variant="ghost"
                  aria-describedby={`draft-${d.id}`}
                  ref={(el) => {
                    if (el) deleteRefs.current.set(d.id, el)
                    else deleteRefs.current.delete(d.id)
                  }}
                  onClick={() => onDelete(d.id)}
                >
                  <Trash2 aria-hidden="true" className="size-5" />
                  {w('deleteDraft')}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

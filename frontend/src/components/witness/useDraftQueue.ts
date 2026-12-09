import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { AnalyzeResponse } from '@/lib/api'
import { analyzeReport, deleteDraft, flushQueue, listDrafts, type Draft, type Sent } from '@/lib/queue'
import type { WKey } from '@/lib/witnessStrings'

/**
 * Offline draft queue for the Witness page: stored drafts, results that arrived from a flush, and the
 * props for the DraftQueue panel. `textRef` is the report box, focused when the last draft is deleted.
 */
export function useDraftQueue(textRef: RefObject<HTMLTextAreaElement | null>) {
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [sent, setSent] = useState<Sent<AnalyzeResponse>[]>([])
  // A queued result opens only when the user asks: it never replaces the form on its own.
  const [viewSent, setViewSent] = useState(false)
  const [queueNote, setQueueNote] = useState<WKey | null>(null)
  const queueHeadingRef = useRef<HTMLHeadingElement>(null)
  const deleteRefs = useRef(new Map<string, HTMLButtonElement>())
  const [focusAfterDelete, setFocusAfterDelete] = useState<string | null>(null)

  const refreshDrafts = useCallback(async () => {
    try {
      setDrafts(await listDrafts())
    } catch {
      setDrafts([])
    }
  }, [])

  // Queued drafts are sent oldest first when the page opens and whenever the phone comes back online.
  // One flush runs per page (shared in queue.ts); results of a flush that outlives this mount wait
  // for the next one. An AI-busy reply keeps the draft for later.
  useEffect(() => {
    let alive = true
    async function flush() {
      if (navigator.onLine === false) return
      let busy = false
      try {
        const done = await flushQueue(analyzeReport, {
          keep: (r) => {
            const b = Boolean(r.card.ai?.busy)
            busy ||= b
            return b
          },
          active: () => alive,
        })
        if (!alive) return
        if (done.length) {
          setSent((s) => [...s, ...done])
          setQueueNote('queueReady')
        } else if (busy) setQueueNote('queueBusy')
      } catch {
        // Storage unavailable: drafts stay where they are.
      }
      if (alive) await refreshDrafts()
    }
    void refreshDrafts().then(() => flush())
    window.addEventListener('online', flush)
    return () => {
      alive = false
      window.removeEventListener('online', flush)
    }
  }, [refreshDrafts])

  // After a delete, focus moves to the next draft's Delete button, else the queue heading, else the
  // report box, so keyboard and screen-reader users are not dropped to the top of the page.
  useEffect(() => {
    if (focusAfterDelete === null) return
    const nextBtn = drafts.find((d) => d.id === focusAfterDelete) ? deleteRefs.current.get(focusAfterDelete) : undefined
    ;(nextBtn ?? (drafts.length ? queueHeadingRef.current : textRef.current))?.focus()
    setFocusAfterDelete(null)
  }, [drafts, focusAfterDelete, textRef])

  async function removeDraft(id: string) {
    const i = drafts.findIndex((d) => d.id === id)
    const after = drafts[i + 1] ?? drafts[i - 1]
    await deleteDraft(id).catch(() => undefined)
    await refreshDrafts()
    setQueueNote('draftDeleted')
    setFocusAfterDelete(after ? after.id : '')
  }

  return {
    sent,
    viewSent,
    refreshDrafts,
    /** Props for the DraftQueue panel. */
    panel: {
      note: queueNote,
      sentCount: sent.length,
      onViewSent: () => setViewSent(true),
      drafts,
      headingRef: queueHeadingRef,
      deleteRefs,
      onDelete: (id: string) => void removeDraft(id),
    },
    /** Stores an updated card on the first queued result. */
    updateNext: (card: AnalyzeResponse['card'], token: AnalyzeResponse['analysis_token']) =>
      setSent((list) => list.map((x, i) => (i === 0 ? { ...x, result: { ...x.result, card, analysis_token: token } } : x))),
    /** Closes the first queued result and drops it from the list. */
    closeNext: () => {
      setSent((list) => list.slice(1))
      setViewSent(false)
      setQueueNote(null)
    },
  }
}

import { CornerLeftUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n, type StringKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { SectionLabel } from './SectionLabel'

export type FootnoteKind = 'transcript' | 'photo' | 'gps' | 'bulletin' | 'other'

export type Footnote = {
  /** Stable id, unique on the page (used in #anchors). */
  id: string
  kind: FootnoteKind
  /** The source itself: a transcript quote, a photo caption, a bulletin title. */
  title: ReactNode
  /** Extra body: a photo with its box, a map link, the official text. */
  detail?: ReactNode
  /** Mono metadata line: coordinates, timestamps, IDs. */
  meta?: string
}

const KIND_LABEL: Record<FootnoteKind, StringKey> = {
  transcript: 'sourceTranscript',
  photo: 'sourcePhoto',
  gps: 'sourceGps',
  bulletin: 'sourceBulletin',
  other: 'sourceOther',
}

/** 1-based number of a note, for the matching FootnoteRef. */
export function footnoteNumber(notes: readonly Footnote[], id: string): number {
  return notes.findIndex((n) => n.id === id) + 1
}

export type FootnoteRefProps = {
  /** The Footnote id this claim cites. */
  noteId: string
  /** Its number (footnoteNumber(notes, id)). */
  n: number
}

/** Superscript citation after a claim. Links to its note; the note links back. */
export function FootnoteRef({ noteId, n }: FootnoteRefProps) {
  const { t } = useI18n()
  return (
    <sup className="ml-0.5 font-mono text-[0.7em] font-medium">
      <a
        id={`ref-${noteId}`}
        href={`#note-${noteId}`}
        aria-label={`${t('evidence')} ${n}`}
        className="inline-block min-w-[1.25em] px-0.5 text-center underline underline-offset-2"
      >
        {n}
      </a>
    </sup>
  )
}

export type FootnotesProps = {
  notes: readonly Footnote[]
  /** Section number for the label ("03 EVIDENCE"). */
  n?: number | string
  /** Section title. Defaults to the translated "Evidence". */
  title?: string
  /** Id of the section heading. Default "evidence-heading". */
  headingId?: string
  className?: string
}

/**
 * The "Evidence" section, set like a footnoted article: numbered notes, each naming its source
 * type (transcript, photo, GPS, bulletin), with a link back to the claim that cites it.
 */
export function Footnotes({ notes, n, title, headingId = 'evidence-heading', className }: FootnotesProps) {
  const { t } = useI18n()
  if (notes.length === 0) return null
  return (
    <section aria-labelledby={headingId} data-testid="footnotes" className={cn('grid gap-2', className)}>
      <SectionLabel n={n} id={headingId}>
        {title ?? t('evidence')}
      </SectionLabel>
      <ol className="grid">
        {notes.map((note, i) => (
          <li
            key={note.id}
            id={`note-${note.id}`}
            className="grid grid-cols-[2.25rem_1fr] gap-x-3 border-b border-rule py-3 target:bg-paper-deep"
          >
            <span className="pt-0.5 font-mono text-sm text-ink-soft">{i + 1}.</span>
            <div className="grid min-w-0 gap-1.5">
              <p className="label-caps text-ink-soft">{t(KIND_LABEL[note.kind])}</p>
              {note.kind === 'transcript' ? (
                <blockquote className="border-l-2 border-ink pl-3 font-serif text-xl italic leading-snug">{note.title}</blockquote>
              ) : (
                <div className="font-medium">{note.title}</div>
              )}
              {note.detail}
              {note.meta && <p className="font-mono text-xs text-ink-soft">{note.meta}</p>}
              <a
                href={`#ref-${note.id}`}
                aria-label={t('backToClaim').replace('{n}', String(i + 1))}
                className="inline-flex min-h-11 w-fit items-center gap-1 text-sm text-ink-soft underline-offset-4 hover:underline"
              >
                <CornerLeftUp aria-hidden="true" className="size-4" />
                <span aria-hidden="true">{i + 1}</span>
              </a>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

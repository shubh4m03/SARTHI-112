import { Mic, Square } from 'lucide-react'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { useW, type WKey } from '@/lib/witnessStrings'
import { formatElapsed } from './helpers'

// Fixed bar heights: decorative, they say "listening", not the real level.
const BARS = [5, 9, 6, 12, 8, 14, 7, 11, 16, 9, 13, 6, 15, 10, 7, 12, 8, 14, 6, 10]

/**
 * Voice capture in the 21st.dev "AI Voice Input" layout (hand-built: the registry needs a signed-in
 * account): one large square mic key, a mono timer, a level strip and a status line. Ink on paper;
 * the only red is the static recording mark. Controlled: the page owns the recorder.
 */
export function VoiceCapture({
  recording,
  seconds,
  transcribing,
  note,
  describedBy,
  onToggle,
}: {
  recording: boolean
  seconds: number
  transcribing: boolean
  note: WKey | null
  describedBy: string
  onToggle: () => void
}) {
  const { w } = useW()
  const reduced = useReducedMotion()
  return (
    <div className="grid gap-3 border-b border-rule pb-4 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-6">
      <button
        type="button"
        aria-pressed={recording}
        aria-describedby={describedBy}
        onClick={onToggle}
        disabled={transcribing}
        className={cn(
          'inline-flex min-h-20 items-center justify-center gap-3 rounded-[2px] border-2 border-ink px-6 text-lg font-semibold disabled:cursor-not-allowed disabled:opacity-60 sm:size-36 sm:flex-col sm:px-3 sm:text-base',
          recording ? 'bg-surface text-ink' : 'bg-ink text-paper',
        )}
      >
        {recording ? <Square aria-hidden="true" className="size-7" /> : <Mic aria-hidden="true" className="size-9" />}
        <span className="text-center leading-tight">{recording ? w('stopRecord') : w('record')}</span>
      </button>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-3 font-mono text-lg tabular-nums">
          {recording ? (
            <p className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="inline-block size-3 bg-st-revoked" />
              <span className="label-caps text-ink">{w('recording')}</span>{' '}
              <span role="timer">{formatElapsed(seconds * 1000)}</span>
              <span className="text-muted"> / 01:00</span>
            </p>
          ) : (
            <p aria-hidden="true" className="text-muted">
              00:00 / 01:00
            </p>
          )}
        </div>
        <div aria-hidden="true" data-testid="voice-bars" className="flex h-7 items-end gap-[3px]">
          {BARS.map((h, i) => (
            <span
              key={i}
              className={cn('block w-[3px] bg-ink', recording ? (reduced ? '' : 'voice-bar') : 'opacity-30')}
              style={{ height: recording ? h + 8 : 3, animationDelay: `${(i % 6) * 90}ms` }}
            />
          ))}
        </div>
        <p className="text-sm text-muted">{w('maxMinute')}</p>
        <output className="block min-h-6" aria-live="polite">
          {transcribing ? w('transcribing') : note ? w(note) : ''}
        </output>
      </div>
    </div>
  )
}

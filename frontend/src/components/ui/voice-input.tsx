import { Mic, Square } from 'lucide-react'
import type { ReactNode } from 'react'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'

export type VoiceInputProps = {
  recording: boolean
  onToggle: () => void
  /** Elapsed recording time, shown as a mono timer. */
  seconds?: number
  /** Accessible name while idle, e.g. "Tap to record". */
  idleLabel: string
  /** Accessible name while recording, e.g. "Stop recording". */
  recordingLabel: string
  /** Line under the timer: "Listening…", a hint, or an error. */
  status?: ReactNode
  disabled?: boolean
  className?: string
  /** Ids of text that describes the record button (e.g. a privacy note). */
  describedBy?: string
  /** Render aria-pressed on the toggle (for pages whose tests treat it as a toggle button). */
  pressed?: boolean
}

// Fixed bar heights: decorative, so they need not follow the real level.
const BARS = [5, 9, 6, 12, 8, 14, 7, 11, 16, 9, 13, 6, 15, 10, 7, 12, 8, 14, 6, 10, 13, 7, 9, 5]

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/**
 * AI Voice Input (21st.dev equivalent, hand-built: the registry needs a signed-in account).
 * Same UX: one large mic button, a mono timer, a level visualizer and a status line.
 * Controlled: the page owns MediaRecorder; this only draws. Bars hold still under reduced motion.
 */
export function VoiceInput({
  recording,
  onToggle,
  seconds = 0,
  idleLabel,
  recordingLabel,
  status,
  disabled,
  className,
  describedBy,
  pressed,
}: VoiceInputProps) {
  const reduced = useReducedMotion()
  return (
    <div className={cn('grid justify-items-center gap-3 border border-ink bg-surface px-4 py-6', className)}>
      <button
        type="button"
        onClick={onToggle}
        disabled={disabled}
        aria-label={recording ? recordingLabel : idleLabel}
        aria-describedby={describedBy}
        aria-pressed={pressed}
        className={cn(
          'grid size-20 place-items-center rounded-[2px] border border-ink disabled:cursor-not-allowed disabled:opacity-60',
          recording ? 'bg-ink text-paper' : 'bg-paper text-ink hover:bg-paper-deep',
        )}
      >
        {recording ? <Square aria-hidden="true" className="size-7" /> : <Mic aria-hidden="true" className="size-8" />}
      </button>
      <p className="font-mono text-lg tabular-nums" aria-hidden={!recording}>
        {mmss(seconds)}
      </p>
      <div aria-hidden="true" className="flex h-6 items-end gap-[3px]">
        {BARS.map((h, i) => (
          <span
            key={i}
            className={cn('block w-[3px] bg-ink', recording ? (reduced ? '' : 'voice-bar') : 'opacity-30')}
            style={{ height: recording ? h + 6 : 3, animationDelay: `${(i % 6) * 90}ms` }}
          />
        ))}
      </div>
      {status != null && (
        <output className="block text-center text-sm text-ink-soft">{status}</output>
      )}
    </div>
  )
}

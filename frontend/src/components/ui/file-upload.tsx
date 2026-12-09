import { FileUp, X } from 'lucide-react'
import { useId, useState, type DragEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type FileUploadProps = {
  /** Visible label of the drop zone, e.g. "Add a screenshot of the message". */
  label: string
  /** Second line, e.g. "Drag a file here or choose one. JPG or PNG, up to 5 MB." */
  hint?: ReactNode
  accept?: string
  /** The chosen file (controlled), shown as a mono filename row. */
  file?: File | null
  onFile: (file: File) => void
  /** Shown as a "Remove" button next to the chosen file. */
  onClear?: () => void
  clearLabel?: string
  disabled?: boolean
  className?: string
  id?: string
  /** Passed to the native input, e.g. "environment" to open the rear camera on phones. */
  capture?: 'user' | 'environment'
  /** Extra ids appended to the input's aria-describedby (e.g. a privacy note). */
  describedBy?: string
}

/**
 * File Upload (21st.dev equivalent, hand-built: the registry needs a signed-in account).
 * Same UX: a ruled drop zone that accepts drag-and-drop or click, then shows the chosen file.
 * The real <input type="file"> stays in the tab order (visually hidden), so keyboard and
 * screen-reader users get the native picker; the zone shows its focus ring.
 */
export function FileUpload({
  label,
  hint,
  accept,
  file,
  onFile,
  onClear,
  clearLabel = 'Remove file',
  disabled,
  className,
  id,
  capture,
  describedBy,
}: FileUploadProps) {
  const autoId = useId()
  const inputId = id ?? `file-${autoId}`
  const hintId = `${inputId}-hint`
  const [over, setOver] = useState(false)

  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault()
    setOver(false)
    const f = e.dataTransfer.files?.[0]
    if (f && !disabled) onFile(f)
  }

  return (
    <div className={cn('grid gap-2', className)}>
      {/* Drag-and-drop is a pointer shortcut; the native file input inside is the keyboard path. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        data-over={over || undefined}
        className={cn(
          'grid min-h-36 cursor-pointer place-items-center gap-2 border border-dashed border-field bg-surface px-4 py-6 text-center focus-within:outline focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus',
          over && 'border-solid border-ink bg-paper-deep',
          disabled && 'cursor-not-allowed opacity-60',
        )}
      >
        <FileUp aria-hidden="true" className="size-7" />
        <span className="text-lg font-semibold">{label}</span>
        {hint != null && (
          <span id={hintId} className="text-sm text-ink-soft">
            {hint}
          </span>
        )}
        <input
          id={inputId}
          type="file"
          accept={accept}
          disabled={disabled}
          capture={capture}
          aria-describedby={[hint != null ? hintId : null, describedBy].filter(Boolean).join(' ') || undefined}
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) onFile(f)
            e.target.value = ''
          }}
        />
      </label>
      {file && (
        <p className="flex min-h-12 items-center justify-between gap-3 border-y border-rule">
          <span className="truncate font-mono text-sm">
            {file.name} · {Math.max(1, Math.round(file.size / 1024))} KB
          </span>
          {onClear && (
            <button
              type="button"
              onClick={onClear}
              aria-label={clearLabel}
              className="grid size-12 shrink-0 place-items-center rounded-[2px] hover:bg-paper-deep"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          )}
        </p>
      )}
    </div>
  )
}

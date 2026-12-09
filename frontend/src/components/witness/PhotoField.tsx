import { Camera } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useW } from '@/lib/witnessStrings'
import type { Photo } from './helpers'

/**
 * Photo drop zone (21st.dev "File Upload" layout, hand-built). The native camera input stays inside
 * the label, so tap, keyboard and screen readers get the system picker; drag-and-drop is a shortcut.
 */
export function PhotoField({
  photo,
  onPhoto,
  onRemove,
}: {
  photo: Photo | null
  onPhoto: (file: File | undefined) => void
  onRemove: () => void
}) {
  const { w } = useW()
  const [over, setOver] = useState(false)
  return (
    <div className="grid gap-3">
      <p id="photo-help" className="text-[15px] text-body">
        {w('photoHelp')}
      </p>
      {/* Drag-and-drop is a pointer shortcut; the native file input inside is the keyboard path. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <label
        htmlFor="photo-input"
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          onPhoto(e.dataTransfer.files?.[0])
        }}
        className={cn(
          'grid min-h-40 cursor-pointer place-items-center gap-2 rounded-[2px] border-[1.5px] border-dashed border-ink bg-paper px-4 py-6 text-center focus-within:outline focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus',
          over && 'border-solid border-ink bg-paper-deep',
        )}
      >
        <span aria-hidden="true" className="inline-flex size-[34px] items-center justify-center rounded-[2px] border-[1.5px] border-current">
          <Camera className="size-[18px]" />
        </span>
        <span className="font-serif text-card text-ink">{w('photoLabel')}</span>
        <span aria-hidden="true" className="text-sm text-muted">
          {w('photoDrop')}
        </span>
        <input
          id="photo-input"
          type="file"
          accept="image/*"
          capture="environment"
          aria-describedby="photo-help input-privacy"
          className="sr-only"
          onChange={(e) => void onPhoto(e.target.files?.[0])}
        />
      </label>
      {photo && (
        <figure className="flex flex-wrap items-center gap-4 border-t border-rule pt-3">
          <img src={photo.url} alt={w('photoAlt')} className="h-28 w-auto border border-ink" />
          <Button variant="ghost" onClick={onRemove}>
            {w('removePhoto')}
          </Button>
        </figure>
      )}
    </div>
  )
}

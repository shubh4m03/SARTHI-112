import { QRCodeSVG } from 'qrcode.react'
import { cn } from '@/lib/utils'

/**
 * Lazy-loaded: qrcode.react stays out of the initial bundle. Fixed light colours in both themes,
 * so a camera can always read it. `decorative` hides it from assistive tech (the link is shown as text nearby).
 */
export default function QrBlock({
  url,
  label,
  size = 176,
  decorative = false,
  className,
}: {
  url: string
  label: string
  size?: number
  decorative?: boolean
  className?: string
}) {
  return (
    <figure
      aria-hidden={decorative || undefined}
      className={cn('inline-grid gap-2 border border-ink bg-[#fbfaf6] p-2', className)}
    >
      <QRCodeSVG value={url} size={size} level="M" bgColor="#fbfaf6" fgColor="#14161a" title={decorative ? undefined : label} />
      {!decorative && <figcaption className="sr-only">{label}</figcaption>}
    </figure>
  )
}

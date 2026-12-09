import { QRCodeSVG } from 'qrcode.react'

/** Lazy-loaded: qrcode.react stays out of the initial bundle. */
export default function QrBlock({ url, label }: { url: string; label: string }) {
  return (
    <figure className="inline-grid gap-2 rounded-xl bg-white p-3">
      <QRCodeSVG value={url} size={176} level="M" title={label} />
      <figcaption className="sr-only">{label}</figcaption>
    </figure>
  )
}

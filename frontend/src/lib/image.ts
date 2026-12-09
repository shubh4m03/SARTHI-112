/** Client-side photo handling: read capture time, then shrink and strip metadata via canvas. */

export const MAX_SIDE = 1600
export const JPEG_QUALITY = 0.8

/** Fit (w, h) inside a max side, keeping aspect ratio. Never upscales. */
export function fitWithin(w: number, h: number, max = MAX_SIDE): { width: number; height: number } {
  if (w <= 0 || h <= 0) return { width: 0, height: 0 }
  const scale = Math.min(1, max / Math.max(w, h))
  return { width: Math.round(w * scale), height: Math.round(h * scale) }
}

/** EXIF DateTimeOriginal as ISO, read BEFORE compression (canvas drops all metadata). */
export async function readCaptureTime(file: File): Promise<string | null> {
  try {
    const exifr = await import('exifr')
    const data = (await exifr.parse(file, ['DateTimeOriginal'])) as { DateTimeOriginal?: Date } | undefined
    const d = data?.DateTimeOriginal
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : null
  } catch {
    return null
  }
}

/** Re-encode on a canvas: max 1600 px, JPEG 0.8. Output has no EXIF/GPS metadata. */
export async function compressImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const { width, height } = fitWithin(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode'))), 'image/jpeg', JPEG_QUALITY),
  )
}

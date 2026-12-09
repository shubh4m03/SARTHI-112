/** Gemini boxes are [ymin, xmin, ymax, xmax] normalised to 0..1000. Scale to a rendered size. */
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

const clamp = (v: number) => Math.min(1000, Math.max(0, v))

/** Maps a [ymin, xmin, ymax, xmax] box on a 0-1000 scale to pixels; null when malformed or empty. */
export function toRect(box: number[], width: number, height: number): Rect | null {
  if (box.length !== 4 || box.some((v) => !Number.isFinite(v))) return null
  const [ymin, xmin, ymax, xmax] = box.map(clamp)
  if (ymax <= ymin || xmax <= xmin) return null
  return {
    x: (xmin / 1000) * width,
    y: (ymin / 1000) * height,
    width: ((xmax - xmin) / 1000) * width,
    height: ((ymax - ymin) / 1000) * height,
  }
}

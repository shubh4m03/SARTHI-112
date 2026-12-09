/** Newsprint grain from the reference: a fixed, static SVG-noise layer behind all content (opacity 0.035). */
export function PaperTexture() {
  return <div aria-hidden="true" data-testid="paper-texture" className="paper-grain pointer-events-none fixed inset-0 -z-10" />
}

import { useEffect, useRef, useState } from 'react'
import { MeshLine } from '@/components/bulletin/MeshBlock'

/**
 * The compact Mesh mode note on card pages. GET /api/app-config is asked only once the note's spot
 * scrolls near the viewport, so opening a card (and its zero-cost polling) never waits on, or pays
 * for, an extra request. Hidden unless an APK is configured; hidden too in a browser without
 * IntersectionObserver (it is optional, never a dead link).
 */
export function CardMeshLine({ className }: { className?: string }) {
  const spot = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = spot.current
    if (near || !el || typeof IntersectionObserver !== 'function') return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true)
      },
      { rootMargin: '400px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [near])
  return <div ref={spot}>{near && <MeshLine className={className} />}</div>
}

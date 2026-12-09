import { useState } from 'react'
import type { Gps } from '@/components/witness/helpers'

/** One-shot location for a report: the fix, its state, and the ask handler. */
export function useGps() {
  const [gps, setGps] = useState<Gps | null>(null)
  const [gpsState, setGpsState] = useState<'idle' | 'asking' | 'ok' | 'denied'>('idle')

  function askLocation() {
    if (!navigator.geolocation) return setGpsState('denied')
    setGpsState('asking')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setGps({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy_m: p.coords.accuracy })
        setGpsState('ok')
      },
      () => setGpsState('denied'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    )
  }

  return { gps, gpsState, askLocation }
}

import { useEffect, useState } from 'react'
import type { Step } from '@/components/witness/helpers'

/** Progress index (0 to 2) for the Analyzing screen: restarts at 0 each time `step` becomes 'analyzing'. */
export function useAnalyzingProgress(step: Step) {
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    if (step !== 'analyzing') return
    setProgress(0)
    const a = window.setTimeout(() => setProgress(1), 1200)
    const b = window.setTimeout(() => setProgress(2), 3000)
    return () => {
      window.clearTimeout(a)
      window.clearTimeout(b)
    }
  }, [step])

  return progress
}

import { useEffect, useState } from 'react'
import { getAppConfig, type AndroidApk } from '@/lib/api'

// One request per page load, shared by every MeshBlock / MeshLine. A failure is not cached, so the
// next mount (e.g. back online) asks again. Anything malformed reads as "not configured".
let pending: Promise<AndroidApk | null> | null = null

/** Loads the Android APK config once and caches it; a failed fetch is not cached and resolves null. */
export function loadAndroidApk(): Promise<AndroidApk | null> {
  pending ??= getAppConfig().then(
    (c) => c.android_apk,
    () => {
      pending = null
      return null
    },
  )
  return pending
}

/** Tests: forget the cached /api/app-config answer. */
export function resetAppConfigCache(): void {
  pending = null
}

export type AppConfigState = {
  /** The configured Android APK, or null when not configured, not loaded yet, or unreachable. */
  androidApk: AndroidApk | null
  loaded: boolean
}

/** GET /api/app-config once; pass enabled=false to skip the request (e.g. a value was given as a prop). */
export function useAppConfig(enabled = true): AppConfigState {
  const [state, setState] = useState<AppConfigState>({ androidApk: null, loaded: false })
  useEffect(() => {
    if (!enabled) return
    let live = true
    loadAndroidApk().then((androidApk) => {
      if (live) setState({ androidApk, loaded: true })
    })
    return () => {
      live = false
    }
  }, [enabled])
  return state
}

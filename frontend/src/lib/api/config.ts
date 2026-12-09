import { request } from './client'

/** Optional Android companion app ("Mesh mode"). Published, not secret: users verify the APK with the hash. */
export interface AndroidApk {
  url: string
  sha256: string
}

export interface AppConfig {
  android_apk: AndroidApk | null
}

function validApk(v: unknown): AndroidApk | null {
  if (typeof v !== 'object' || v === null) return null
  const { url, sha256 } = v as Record<string, unknown>
  if (typeof url !== 'string' || typeof sha256 !== 'string') return null
  if (!/^https?:\/\//i.test(url) || !/^[0-9a-f]{64}$/i.test(sha256)) return null
  return { url, sha256: sha256.toLowerCase() }
}

/** GET /api/app-config. Anything malformed reads as "not configured", so no dead download link is shown. */
export async function getAppConfig(): Promise<AppConfig> {
  const raw = await request<unknown>('/api/app-config')
  const apk = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>).android_apk : null
  return { android_apk: validApk(apk) }
}

import type { CKey } from '@/components/card/strings'
import type { SampleId } from '@/lib/api'
import type { StringKey } from '@/lib/i18n'

export const MAX = 2000

/** One sample forward button: label key, server-side id and the text it fills in. */
export type Sample = { key: StringKey; id: SampleId; text: string }

export type Geo = { lat: number; lng: number; accuracy_m: number }
export type GeoState = { kind: 'idle' } | { kind: 'asking' } | { kind: 'ok'; geo: Geo } | { kind: 'denied' }

/** What the drop zone holds. A text file fills the message box; a photo is a local reference only (never sent). */
export type Upload = { file: File; previewUrl: string | null; note: CKey } | { file: null; note: CKey | null }

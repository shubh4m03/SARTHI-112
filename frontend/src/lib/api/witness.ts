import { jsonInit, request } from './client'
import type { AiMeta, SampleId, VerificationCheck } from './cards'

// ---------------------------------------------------------------- Witness mode

export type Priority = 'CRITICAL' | 'HIGH' | 'MEDIUM'

export interface ClarifyingQuestion {
  id: string
  text: Record<'en' | 'hi' | 'pa', string>
  field: string
}

export interface FirstAid {
  id: string
  attribution: Record<'en' | 'hi' | 'pa', string>
  steps: Record<'en' | 'hi' | 'pa', string[]>
}

export interface GeoPoint {
  lat: number
  lng: number
  accuracy_m: number | null
}

export interface IncidentCard {
  incident_type: string
  priority: Priority
  fields: VerificationCheck[]
  operator_script: Record<'en' | 'hi' | 'pa', string>
  first_aid: FirstAid
  clarifying_question: ClarifyingQuestion | null
  location: GeoPoint | null
  warnings: string[]
  generated_at: string
  ai: AiMeta | null
  call_112: 'tel:112'
}

export interface Detection {
  label: string
  box_2d: number[]
  supports: string
}

export interface ImageAnalysis {
  incident_type: string
  visible_people_min: number | null
  detections: Detection[]
}

export interface AnalyzeResponse {
  extraction: unknown
  image_analysis: ImageAnalysis | null
  card: IncidentCard
  analysis_token: string
}

export interface ClarifyResponse {
  card: IncidentCard
  analysis_token: string
}

export interface AnalyzeInput {
  text: string
  image?: Blob | null
  lat?: number
  lng?: number
  accuracy_m?: number
  exif_time?: string | null
  /** Set only while the text is the untouched sample report; sent as sample_id. */
  sampleId?: SampleId | null
}

export const witnessApi = {
  transcribe(audio: Blob): Promise<{ transcript: string; language: string }> {
    const fd = new FormData()
    fd.append('audio', audio, 'voice.webm')
    return request('/api/transcribe', { method: 'POST', body: fd })
  },
  analyze(input: AnalyzeInput): Promise<AnalyzeResponse> {
    const fd = new FormData()
    fd.append('text', input.text)
    if (input.image) fd.append('image', input.image, 'photo.jpg')
    if (input.lat !== undefined && input.lng !== undefined) {
      fd.append('lat', String(input.lat))
      fd.append('lng', String(input.lng))
      if (input.accuracy_m !== undefined) fd.append('accuracy_m', String(Math.round(input.accuracy_m)))
    }
    fd.append('captured_at', new Date().toISOString())
    if (input.exif_time) fd.append('exif_time', input.exif_time)
    if (input.sampleId) fd.append('sample_id', input.sampleId)
    return request('/api/witness/analyze', { method: 'POST', body: fd })
  },
  clarify(token: string, questionId: string, answer: 'yes' | 'no' | 'not_sure'): Promise<ClarifyResponse> {
    return request('/api/witness/clarify', jsonInit({ analysis_token: token, question_id: questionId, answer }))
  },
  share(token: string): Promise<{ card_id: string }> {
    return request('/api/witness/share', jsonInit({ analysis_token: token }))
  },
}

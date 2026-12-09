import { jsonInit, request } from './client'
import type { CardView, SampleId } from './cards'

interface Grounded<T> {
  value: T | null
  quote: string | null
  confidence: number
}

export interface ClaimExtraction {
  hazard: Grounded<string>
  place: Grounded<string>
  claimed_source: Grounded<string>
  claimed_instruction: Grounded<string>
  claimed_time: Grounded<string>
  /** RELAXING = the forward says a restriction is over ("lockdown lifted"). */
  direction: Grounded<'PROTECTIVE' | 'RELAXING' | 'UNKNOWN'>
  forward_pressure: boolean
  language: string
  suspicious_instructions_detected: boolean
}

export interface CheckResponse {
  card: CardView
  extraction: ClaimExtraction
}

export interface CheckInput {
  text: string
  lat?: number
  lng?: number
  accuracy_m?: number
  /** Set only while the text is an untouched sample; sent as sample_id. */
  sampleId?: SampleId | null
}

/** Posts a message to /api/check; a picked sample is sent as sample_id. */
export function checkMessage(input: CheckInput): Promise<CheckResponse> {
  const { sampleId, ...body } = input
  return request<CheckResponse>('/api/check', jsonInit(sampleId ? { ...body, sample_id: sampleId } : body))
}

import { useState } from 'react'
import { useRecorder } from '@/components/witness/useRecorder'
import { witnessApi } from '@/lib/api'
import type { WKey } from '@/lib/witnessStrings'

/** Voice capture for the report box: records, transcribes, and hands the transcript to `onTranscript`. */
export function useVoiceInput(onTranscript: (transcript: string) => void) {
  const [voiceNote, setVoiceNote] = useState<WKey | null>(null)
  const [transcribing, setTranscribing] = useState(false)

  const recorder = useRecorder(
    async (blob) => {
      setTranscribing(true)
      setVoiceNote(null)
      try {
        const r = await witnessApi.transcribe(blob)
        onTranscript(r.transcript)
      } catch {
        setVoiceNote('transcribeFailed')
      } finally {
        setTranscribing(false)
      }
    },
    () => setVoiceNote('micUnavailable'),
  )

  return {
    recording: recorder.recording,
    seconds: recorder.seconds,
    transcribing,
    note: voiceNote,
    onToggle: () => (recorder.recording ? recorder.stop() : void recorder.start()),
  }
}

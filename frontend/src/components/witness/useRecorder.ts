import { useEffect, useRef, useState } from 'react'
import { MAX_RECORD_S } from './helpers'

/** Tap-to-record voice input. Auto-stops at 60 s, then the audio is transcribed. */
export function useRecorder(onAudio: (blob: Blob) => void, onUnavailable: () => void) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const rec = useRef<MediaRecorder | null>(null)
  const timer = useRef<number | null>(null)
  const alive = useRef(true)

  function cleanup() {
    if (timer.current !== null) window.clearInterval(timer.current)
    timer.current = null
    rec.current?.stream.getTracks().forEach((t) => t.stop())
    rec.current = null
    setRecording(false)
  }
  useEffect(() => {
    alive.current = true
    return () => {
      // Leaving the page: stop the mic and drop the recording. Nothing is uploaded.
      alive.current = false
      if (rec.current) rec.current.onstop = null
      stop()
      cleanup()
    }
  }, [])

  async function start() {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return onUnavailable()
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      return onUnavailable()
    }
    const mime = MediaRecorder.isTypeSupported?.('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : ''
    const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
    const chunks: Blob[] = []
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    r.onstop = () => {
      const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' })
      cleanup()
      if (blob.size && alive.current) onAudio(blob)
    }
    rec.current = r
    r.start()
    setSeconds(0)
    setRecording(true)
    timer.current = window.setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_RECORD_S) stop()
        return Math.min(s + 1, MAX_RECORD_S)
      })
    }, 1000)
  }
  function stop() {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop()
  }
  return { recording, seconds, start, stop }
}

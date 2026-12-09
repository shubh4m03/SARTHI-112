import { Copy, Share2, Square, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { IncidentCard } from '@/lib/api'
import type { Lang } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { useW } from '@/lib/witnessStrings'

const VOICE_LANG: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', pa: 'pa-IN' }

/** Pick a voice for the language; English may fall back to any English voice. */
export function pickVoice(voices: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice | null {
  const exact = voices.find((v) => v.lang.replace('_', '-').toLowerCase() === VOICE_LANG[lang].toLowerCase())
  if (exact) return exact
  return voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ?? null
}

/** "Tell the operator": the deterministic script with read-aloud, copy and share. Never animated. */
export function ScriptPanel({
  script,
  speakForMe = false,
  readOnly = false,
}: {
  script: IncidentCard['operator_script']
  speakForMe?: boolean
  readOnly?: boolean
}) {
  const { w, lang: uiLang } = useW()
  const [lang, setLang] = useState<Lang>(uiLang)
  const [note, setNote] = useState('')
  const [speaking, setSpeaking] = useState(false)
  useEffect(() => setLang(uiLang), [uiLang])
  useEffect(() => () => window.speechSynthesis?.cancel(), [])
  const text = script[lang]

  function speak() {
    const synth = window.speechSynthesis
    if (!synth) return setNote(w('noVoice'))
    if (speaking) {
      synth.cancel()
      return setSpeaking(false)
    }
    const voice = pickVoice(synth.getVoices(), lang)
    if (!voice) return setNote(w('noVoice'))
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice
    u.lang = voice.lang
    u.rate = 0.9
    u.onend = () => setSpeaking(false)
    setNote('')
    setSpeaking(true)
    synth.speak(u)
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setNote(w('copied'))
    } catch {
      setNote('')
    }
  }
  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ text })
        return
      } catch {
        return
      }
    }
    window.location.href = `sms:?body=${encodeURIComponent(text)}`
  }

  return (
    <section aria-labelledby="script-h" className="grid gap-3 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
      <h2 id="script-h" className="font-serif text-act font-normal text-ink">
        {w('tellOperator')}
      </h2>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">{w('scriptLanguage')}</legend>
        {(['en', 'hi', 'pa'] as Lang[]).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={lang === l}
            onClick={() => setLang(l)}
            lang={l}
            className={cn(
              'min-h-12 rounded-[2px] border-2 px-3 font-semibold',
              lang === l ? 'border-ink bg-ink text-paper' : 'border-ink bg-surface text-ink hover:bg-paper-deep',
            )}
          >
            {l === 'en' ? 'English' : l === 'hi' ? 'हिंदी' : 'ਪੰਜਾਬੀ'}
          </button>
        ))}
      </fieldset>
      <p lang={lang} data-testid="operator-script" className={cn('font-medium leading-relaxed', speakForMe ? 'text-3xl' : 'text-lg')}>
        {text}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={speak} size={speakForMe ? 'lg' : 'md'} className="border-2 border-ink">
          {speaking ? <Square aria-hidden="true" className="size-5" /> : <Volume2 aria-hidden="true" className="size-5" />}
          {speaking ? w('stop') : speakForMe ? w('playSpeaker') : w('readAloud')}
        </Button>
        <Button variant="outline" className="border-2" onClick={copy}>
          <Copy aria-hidden="true" className="size-5" />
          {w('copy')}
        </Button>
        {!readOnly && (
          <Button variant="outline" className="border-2" onClick={share}>
            <Share2 aria-hidden="true" className="size-5" />
            {w('shareText')}
          </Button>
        )}
      </div>
      <output className="block min-h-6 text-sm">{note}</output>
    </section>
  )
}

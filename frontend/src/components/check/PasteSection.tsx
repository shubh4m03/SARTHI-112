import { PrivacyNotice } from '@/components/AiMeta'
import { useC } from '@/components/card/strings'
import { CharCounter } from '@/components/CharCounter'
import { MAX, type Sample, type Upload } from '@/components/check/shared'
import { Button } from '@/components/ui/button'
import { FileUpload } from '@/components/ui/file-upload'
import { Textarea } from '@/components/ui/input'
import { OUTLINE, Panel, StepHeading } from '@/components/witness/ui'
import { useI18n } from '@/lib/i18n'

type Props = {
  text: string
  /** Called with the edited text, already cut to MAX characters. */
  onText: (value: string) => void
  samples: Sample[]
  onSample: (sample: Sample) => void
  upload: Upload
  previewUrl: string | null
  onFile: (file: File) => void
  onClearUpload: () => void
}

/** 01 Paste: the message box, sample forwards and the local-only file drop zone. */
export function PasteSection({ text, onText, samples, onSample, upload, previewUrl, onFile, onClearUpload }: Props) {
  const { t } = useI18n()
  const { c } = useC()
  return (
    <section aria-labelledby="check-paste-h" className="grid gap-3.5">
      <StepHeading n={1} id="check-paste-h">
        {c('stepPaste')}
      </StepHeading>
      <Panel className="grid gap-5">
        <div className="grid gap-2">
          <label htmlFor="msg" className="font-serif text-card text-ink">
            {t('pasteLabel')}
          </label>
          <Textarea
            id="msg"
            value={text}
            onChange={(e) => onText(e.target.value.slice(0, MAX))}
            maxLength={MAX}
            rows={6}
            aria-describedby="msg-count msg-privacy"
            className="border-[1.5px] border-ink bg-paper"
          />
          <CharCounter id="msg-count" used={text.length} max={MAX} label={t('charsLeft')} />
          <PrivacyNotice id="msg-privacy" />
        </div>

        <fieldset className="grid gap-2 border-t border-rule pt-3">
          <legend className="label-caps float-left mb-2 w-full text-muted">{t('trySample')}</legend>
          <div className="flex flex-wrap gap-2">
            {samples.map((s) => (
              <Button key={s.key} variant="outline" className={OUTLINE} onClick={() => onSample(s)}>
                {t(s.key)}
              </Button>
            ))}
          </div>
        </fieldset>

        {/* A UI wrapper around the text flow: nothing here is uploaded. A text file fills the box above;
            a photo of a printed notice is shown only on this phone so its words can be typed in. */}
        <div className="grid gap-3 border-t border-rule pt-3">
          <FileUpload
            id="notice-file"
            label={c('uploadLabel')}
            hint={c('uploadHint')}
            accept="image/jpeg,image/png,image/webp,text/plain,.txt"
            file={upload.file}
            onFile={onFile}
            onClear={onClearUpload}
            clearLabel={c('uploadClear')}
            className="[&>label]:rounded-[2px] [&>label]:border-[1.5px] [&>label]:border-ink [&>label]:bg-paper"
          />
          <output data-testid="upload-note" className="block text-[15px] text-body">
            {upload.note ? c(upload.note) : ''}
          </output>
          {previewUrl && (
            <img
              src={previewUrl}
              alt={c('uploadPhotoAlt')}
              className="block max-h-80 w-auto max-w-full rounded-[2px] border-2 border-ink"
            />
          )}
        </div>
      </Panel>
    </section>
  )
}

import { Copy, QrCode, Share2 } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { SectionLabel } from '@/components/bulletin/SectionLabel'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { useC } from './strings'

const QrBlock = lazy(() => import('@/components/QrBlock'))

export function Share({ url }: { url: string }) {
  const { t } = useI18n()
  const { c } = useC()
  const [copied, setCopied] = useState(false)
  const [qr, setQr] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'SARTHI-112', url })
        return
      } catch {
        /* user dismissed: fall through to copy */
      }
    }
    await copy()
  }

  return (
    <section aria-labelledby="share-h" className="grid gap-3 rounded-[2px] border-2 border-ink bg-surface p-[18px]">
      <SectionLabel as="h2" id="share-h" className="mb-0">
        {c('cardSide')}
      </SectionLabel>
      <div className="grid gap-2">
        <Button onClick={share}>
          <Share2 aria-hidden="true" className="size-5" />
          {t('share')}
        </Button>
        <Button variant="outline" onClick={copy}>
          <Copy aria-hidden="true" className="size-5" />
          {t('copyLink')}
        </Button>
        <Button variant="outline" onClick={() => setQr((v) => !v)} aria-expanded={qr}>
          <QrCode aria-hidden="true" className="size-5" />
          {t('showQr')}
        </Button>
      </div>
      <output className="block text-sm">{copied ? t('copied') : ''}</output>
      {qr && (
        <Suspense fallback={<output>{t('loading')}</output>}>
          <QrBlock url={url} label={t('qrLabel')} />
        </Suspense>
      )}
    </section>
  )
}

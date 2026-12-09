import { useId } from 'react'
import type { AndroidApk } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Icon } from './icons'
import { useAppConfig } from './useAppConfig'

export type MeshBlockProps = {
  /** The configured APK. Omit to read GET /api/app-config; null hides the block. */
  apk?: AndroidApk | null
  /** Heading level of "Pass verified cards ...". Default 3 (under a section label h2). */
  headingLevel?: 2 | 3 | 4
  className?: string
}

/** The configured APK from the prop, or from /api/app-config when the prop is omitted. */
function useApk(apk: AndroidApk | null | undefined): AndroidApk | null {
  const fetched = useAppConfig(apk === undefined)
  return apk === undefined ? fetched.androidApk : apk
}

/**
 * "No internet? Mesh mode" from the reference: light-blue panel, 2px ink border, a hard 4px offset in
 * the corroborated blue, steps that are true today, the APK download, its labels, the full SHA-256 and
 * the open-source mesh attribution. Renders nothing unless an APK is configured: no dead download links.
 */
export function MeshBlock({ apk, headingLevel = 3, className }: MeshBlockProps) {
  const { t } = useI18n()
  const id = useId()
  const config = useApk(apk)
  if (!config) return null
  const H = (`h${headingLevel}` as 'h2' | 'h3' | 'h4')
  return (
    <section
      aria-labelledby={id}
      data-testid="mesh-block"
      className={cn('my-[22px] rounded-[2px] border-2 border-ink bg-mesh p-[18px] shadow-offset-corr', className)}
    >
      <p className="flex items-center justify-between gap-3 font-mono text-[0.6875rem] font-medium uppercase tracking-[0.12em] text-st-corroborated">
        <span>{t('meshTop')}</span>
        <span className="rounded-[2px] border border-current px-1.5 py-0.5 text-[0.625rem] tracking-[0.1em]">{t('meshTag')}</span>
      </p>
      <H id={id} className="mb-1.5 mt-2.5 font-serif text-mesh-title font-normal text-ink">
        {t('meshHeading')}
      </H>
      <p className="text-sm text-body">{t('meshBody')}</p>
      <ol className="mb-3 ml-[18px] mt-2.5 list-decimal text-sm text-body">
        <li>{t('meshStep1')}</li>
        <li>{t('meshStep2')}</li>
        <li>{t('meshStep3')}</li>
      </ol>
      <a
        href={config.url}
        rel="noopener"
        data-testid="mesh-download"
        className="flex min-h-12 items-center justify-center gap-2 rounded-[2px] bg-ink px-3 font-semibold text-paper no-underline"
      >
        <Icon name="download" strokeWidth={2.4} className="size-4" />
        {t('meshDownload')}
      </a>
      <p className="mt-2 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted">{t('meshLabels')}</p>
      <p data-testid="mesh-sha" className="mt-1 break-all font-mono text-[0.6875rem] text-muted">
        SHA-256: {config.sha256}
      </p>
      <p lang="en" className="mt-2 border-t border-mesh-rule pt-2 text-xs text-muted">
        {t('meshAttribution')}
      </p>
    </section>
  )
}

/**
 * The compact mesh note for card pages: one line on the light-blue panel with the download link,
 * labels, full SHA-256 and the attribution. Hidden unless an APK is configured.
 */
export function MeshLine({ apk, className }: Omit<MeshBlockProps, 'headingLevel'>) {
  const { t } = useI18n()
  const config = useApk(apk)
  if (!config) return null
  return (
    <aside
      aria-label={t('meshTop')}
      data-testid="mesh-line"
      className={cn('rounded-[2px] border border-l-4 border-ink border-l-st-corroborated bg-mesh px-3.5 py-2.5 text-sm text-body', className)}
    >
      <p>
        <Icon name="download" className="mr-1.5 inline size-3.5 align-[-2px]" />
        {t('meshLine')}{' '}
        <a href={config.url} rel="noopener" data-testid="mesh-download" className="font-semibold text-ink underline underline-offset-2">
          {t('meshLineLink')}
        </a>
        <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted"> · {t('meshLabels')}</span>
      </p>
      <p data-testid="mesh-sha" className="mt-1 break-all font-mono text-[0.6875rem] text-muted">
        SHA-256: {config.sha256}
      </p>
      <p lang="en" className="mt-1 text-xs text-muted">
        {t('meshAttribution')}
      </p>
    </aside>
  )
}

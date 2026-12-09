import { Info, TriangleAlert } from 'lucide-react'
import type { AiMeta } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/**
 * Small provenance line under an AI-read result: a labelled sample, or which model and prompt read it.
 * Nothing for a busy/unavailable result (the busy banner says that instead).
 */
export function AiMetaLine({ ai, className }: { ai: AiMeta | null | undefined; className?: string }) {
  const { t } = useI18n()
  if (!ai || ai.busy || ai.source === 'unavailable') return null
  if (ai.source === 'sample') {
    return (
      <p data-testid="ai-meta" className={cn('flex flex-wrap items-center gap-2 font-mono text-xs text-muted', className)}>
        <span
          data-testid="sample-badge"
          className="label-caps rounded-[2px] border-[1.5px] border-dashed border-ink bg-surface px-2 py-0.5 text-ink"
        >
          {t('aiSampleBadge')}
        </span>
        {t('aiSampleLine')}
      </p>
    )
  }
  const line = t('aiReadBy').replace('{model}', ai.model ?? 'Gemini').replace('{prompt}', ai.prompt_version)
  return (
    <p data-testid="ai-meta" className={cn('font-mono text-xs text-muted', className)}>
      {ai.source === 'cache' ? `${line} · ${t('aiCached')}` : line}
    </p>
  )
}

/** Fail-closed notice: the AI check was busy, so only offline basic guidance is shown. Never animated. */
export function AiBusyBanner() {
  const { t } = useI18n()
  return (
    <p
      data-testid="ai-busy"
      className="flex items-start gap-3 rounded-[2px] border-2 border-ink border-l-8 border-l-st-unconfirmed bg-surface p-4 text-lg font-semibold text-ink"
    >
      <TriangleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-st-unconfirmed" />
      {t('aiBusy')}
    </p>
  )
}

/** Shown next to every input that goes to Gemini. Referenced by the inputs' aria-describedby. */
export function PrivacyNotice({ id }: { id: string }) {
  const { t } = useI18n()
  return (
    <p id={id} data-testid="privacy-notice" className="flex items-start gap-2 text-sm text-muted">
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {t('privacyNotice')}
    </p>
  )
}

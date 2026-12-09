import { useEffect, useRef } from 'react'
import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom'
import { Call112, Shell } from '@/components/Layout'
import { Button, buttonVariants } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'

const RELOAD_FLAG = 'chunk-reload-once'

/** A lazy chunk that no longer exists (e.g. after a redeploy) fails with these messages. */
export function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '')
  return /dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically/i.test(
    msg,
  )
}

function Message({ title, body, reload, code }: { title: string; body: string; reload?: boolean; code?: string }) {
  const { t } = useI18n()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <section aria-labelledby="err-title" className="grid max-w-3xl gap-5 py-2 desk:py-6">
      <p
        aria-hidden="true"
        className="label-caps flex gap-2.5 border-t-[3px] border-ink pt-2 text-muted [border-top-style:double]"
      >
        <span className="text-ink">{code ?? 'ERR'}</span>
        <span>SARTHI-112</span>
      </p>
      <h1 id="err-title" ref={heading} tabIndex={-1} className="font-serif text-lead font-normal outline-none">
        {title}
      </h1>
      <p className="max-w-[60ch] border-t border-rule pt-4 text-dek text-muted">{body}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Call112 />
        {reload && (
          <Button variant="outline" onClick={() => window.location.reload()}>
            {t('reload')}
          </Button>
        )}
        <Link to="/" className={buttonVariants({ variant: 'ghost' })}>
          {t('goHome')}
        </Link>
      </div>
    </section>
  )
}

/** 404 page. */
export function NotFound() {
  const { t } = useI18n()
  return <Message code="404" title={t('notFoundTitle')} body={t('notFoundBody')} />
}

/** Router errorElement: keeps the header with Call 112 on every failure path. */
export function RootError() {
  const { t } = useI18n()
  const error = useRouteError()
  const chunk = isChunkLoadError(error)
  useEffect(() => {
    // A stale tab after a redeploy: reload once to fetch the new asset hashes.
    if (chunk && !sessionStorage.getItem(RELOAD_FLAG)) {
      sessionStorage.setItem(RELOAD_FLAG, '1')
      window.location.reload()
    }
  }, [chunk])
  const notFound = isRouteErrorResponse(error) && error.status === 404
  return (
    <Shell>
      {notFound ? (
        <NotFound />
      ) : (
        <Message title={t('errorTitle')} body={t('errorBody')} reload />
      )}
    </Shell>
  )
}

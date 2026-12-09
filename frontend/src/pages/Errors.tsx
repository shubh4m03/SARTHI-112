import { useEffect, useRef } from 'react'
import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom'
import { Call112, Shell } from '@/components/Layout'
import { useI18n } from '@/lib/i18n'

const RELOAD_FLAG = 'chunk-reload-once'

/** A lazy chunk that no longer exists (e.g. after a redeploy) fails with these messages. */
export function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '')
  return /dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically/i.test(
    msg,
  )
}

function Message({ title, body, reload }: { title: string; body: string; reload?: boolean }) {
  const { t } = useI18n()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <section aria-labelledby="err-title" className="grid gap-4 py-6">
      <h1 id="err-title" ref={heading} tabIndex={-1} className="font-serif text-3xl font-semibold outline-none">
        {title}
      </h1>
      <p className="text-lg">{body}</p>
      <div className="flex flex-wrap gap-3">
        <Call112 />
        {reload && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-12 rounded-xl border-2 border-ink px-5 font-semibold"
          >
            {t('reload')}
          </button>
        )}
        <Link to="/" className="inline-flex min-h-12 items-center rounded-xl px-5 font-semibold underline">
          {t('goHome')}
        </Link>
      </div>
    </section>
  )
}

export function NotFound() {
  const { t } = useI18n()
  return <Message title={t('notFoundTitle')} body={t('notFoundBody')} />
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

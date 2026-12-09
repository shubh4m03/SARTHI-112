import { useEffect, useRef } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { CardBody } from '@/components/card/CardBody'
import { CardMeshLine } from '@/components/card/CardMeshLine'
import { OfflineNotice } from '@/components/card/OfflineNotice'
import { useI18n } from '@/lib/i18n'
import { useLiveCard } from '@/lib/useLiveCard'
import type { BusyCheckState } from '@/pages/Check'

// Public import paths kept: tests and callers import these from '@/pages/CardPage'.
export { CardBody } from '@/components/card/CardBody'
export { formatVerified } from '@/components/card/OfflineNotice'

/** Route /c/:id: live card view with offline fallback to the saved copy. */
export default function CardPage() {
  const { id = '' } = useParams()
  const { t, tk } = useI18n()
  // Set by the Check page only when the AI check was busy; stays in this tab's history, never sent.
  const routeState = useLocation().state as Partial<BusyCheckState> | null
  const ownText = typeof routeState?.ownText === 'string' ? routeState.ownText : null
  const live = useLiveCard(id)
  const focused = useRef(false)

  const card = live.state === 'ok' ? live.card : null
  const changedAt = live.state === 'ok' ? live.changedAt : null
  const offline = live.state === 'ok' && live.offline
  const verifiedAt = live.state === 'ok' ? live.verifiedAt : null

  useEffect(() => {
    if (card && !focused.current) {
      focused.current = true
      document.getElementById('card-title')?.focus()
    }
  }, [card])

  // Announce authority changes: assertive only when the alert is cancelled, polite otherwise.
  // The version number makes every authority change a new text, so a second UPDATE with the
  // same verdict is still announced (live regions only speak when their text changes).
  const announcement =
    card && changedAt !== null && card.verdict
      ? `${t('updatedBanner')} ${tk(`verdict_${card.verdict}`)}. ${card.official?.headline ?? ''} (v${card.official?.version ?? 0})`
      : ''
  const urgent = card?.verdict === 'OFFICIAL_CANCELLED'

  return (
    <div className="grid gap-4">
      <div className="sr-only" aria-live="polite">
        {urgent ? '' : announcement}
      </div>
      <div className="sr-only" aria-live="assertive">
        {urgent ? announcement : ''}
      </div>
      <OfflineNotice offline={offline} verifiedAt={verifiedAt} />
      {live.state === 'loading' && <output>{t('loading')}</output>}
      {(live.state === 'not-found' || live.state === 'error') && (
        <section aria-labelledby="gone-h" className="grid max-w-3xl gap-4">
          <p aria-hidden="true" className="label-caps flex gap-2.5 border-t-[3px] border-ink pt-2 text-muted [border-top-style:double]">
            <span className="text-ink">{live.state === 'not-found' ? '404' : 'ERR'}</span>
            <span>{t('cardTitle')}</span>
          </p>
          <h1 id="gone-h" className="font-serif text-lead font-normal text-ink">
            {live.state === 'not-found' ? t('linkExpired') : t('errGeneric')}
          </h1>
          <Link to="/check" className="justify-self-start text-lg font-semibold underline underline-offset-4">
            {t('checkAnother')}
          </Link>
        </section>
      )}
      {card && <CardBody card={card} changedAt={changedAt} offline={offline} ownText={ownText} aside={<CardMeshLine />} />}
      {card && (
        <Link to="/check" className="justify-self-start py-3 text-lg font-semibold underline underline-offset-4">
          {t('checkAnother')}
        </Link>
      )}
    </div>
  )
}

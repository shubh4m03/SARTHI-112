import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { LANGS, useI18n } from '@/lib/i18n'
import { OFFLINE_LINK_LABEL } from '@/lib/offlineStrings'
import { cn } from '@/lib/utils'
import { Call112 } from './Call112'

function usePersistentToggle(key: string, className: string): [boolean, () => void] {
  const [on, setOn] = useState(() => localStorage.getItem(key) === '1')
  useEffect(() => {
    document.documentElement.classList.toggle(className, on)
    localStorage.setItem(key, on ? '1' : '0')
  }, [on, key, className])
  return [on, () => setOn((v) => !v)]
}

const SHORT: Record<string, string> = { en: 'EN', hi: 'हिं', pa: 'ਪੰ' }
/** Accessible names start with the visible text (WCAG 2.5.3 Label in Name). */
const LANG_NAME: Record<string, string> = { en: 'EN, English', hi: 'हिं, Hindi', pa: 'ਪੰ, Punjabi' }
const BTN = 'inline-flex h-10 items-center px-1 uppercase hover:text-ink aria-pressed:text-ink aria-pressed:underline aria-pressed:underline-offset-4'
const NAV = 'inline-flex h-10 items-center no-underline hover:text-ink aria-[current=page]:text-ink aria-[current=page]:underline aria-[current=page]:underline-offset-4'

/**
 * The reference util bar (40px, mono 12px uppercase, muted): primary nav on the left, language
 * switch (EN · हिं · ਪੰ) with large-text and dark-mode toggles, and Call 112 on the right.
 * Under 900px the nav collapses to the Offline link and Call 112 moves to the sticky bottom bar.
 */
export function UtilBar({ className }: { className?: string }) {
  const { t, lang, setLang } = useI18n()
  const [large, toggleLarge] = usePersistentToggle('largeText', 'large-text')
  const [dark, toggleDark] = usePersistentToggle('dark', 'dark')
  const links = [
    { to: '/', label: t('navBulletin'), end: true },
    { to: '/witness', label: t('navWitness') },
    { to: '/check', label: t('navCheck') },
    { to: '/offline', label: OFFLINE_LINK_LABEL[lang] },
  ]
  return (
    <div data-testid="util-bar" className={cn('border-b border-rule font-mono text-xs uppercase tracking-[0.04em] text-muted', className)}>
      <div className="mx-auto flex min-h-10 max-w-[1240px] flex-wrap items-center justify-between gap-x-4 px-6">
        <nav aria-label={t('navPrimary')} className="flex gap-[18px]">
          {links.map((l, i) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={cn(NAV, i < 3 && 'max-desk:hidden')}>
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <fieldset className="m-0 flex items-center gap-1 border-0 p-0">
            <legend className="sr-only">{t('language')}</legend>
            {LANGS.map((l, i) => (
              <span key={l.code} className="inline-flex items-center gap-1">
                {i > 0 && <span aria-hidden="true">·</span>}
                <button type="button" lang={l.code} aria-label={LANG_NAME[l.code]} aria-pressed={lang === l.code} onClick={() => setLang(l.code)} className={BTN}>
                  {SHORT[l.code]}
                </button>
              </span>
            ))}
          </fieldset>
          <button type="button" onClick={toggleLarge} aria-pressed={large} aria-label={t('largeText')} className={cn(BTN, 'normal-case')}>
            Aa
          </button>
          <button type="button" onClick={toggleDark} aria-pressed={dark} aria-label={t('darkMode')} className={BTN}>
            {dark ? <Sun aria-hidden="true" className="size-3.5" /> : <Moon aria-hidden="true" className="size-3.5" />}
          </button>
        </div>
        <Call112 size="util" className="max-desk:hidden" />
      </div>
    </div>
  )
}

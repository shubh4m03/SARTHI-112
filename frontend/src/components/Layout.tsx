import { Moon, Phone, Sun, Type, WifiOff } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, Outlet } from 'react-router-dom'
import { LANGS, useI18n, type Lang } from '@/lib/i18n'
import { OFFLINE_LINK_LABEL } from '@/lib/offlineStrings'

/** The Call 112 action. Never disabled, never animated, never hidden. */
export function Call112({ className = '' }: { className?: string }) {
  const { t } = useI18n()
  return (
    <a
      href="tel:112"
      aria-label={t('call112Label')}
      data-testid="call-112"
      className={`inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-sos px-5 text-lg font-bold text-white shadow-sm hover:bg-sos-hover ${className}`}
    >
      <Phone aria-hidden="true" className="size-5" />
      {t('call112')}
    </a>
  )
}

function usePersistentToggle(key: string, className: string): [boolean, () => void] {
  const [on, setOn] = useState(() => localStorage.getItem(key) === '1')
  useEffect(() => {
    document.documentElement.classList.toggle(className, on)
    localStorage.setItem(key, on ? '1' : '0')
  }, [on, key, className])
  return [on, () => setOn((v) => !v)]
}

/** Page chrome (skip link, header with Call 112, footer). Also used by the router error page. */
export function Shell({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useI18n()
  const [large, toggleLarge] = usePersistentToggle('largeText', 'large-text')
  const [dark, toggleDark] = usePersistentToggle('dark', 'dark')

  return (
    <>
      <a href="#main" className="skip-link">
        {t('skip')}
      </a>
      <header className="sticky top-0 z-50 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-3 py-2">
          <Link to="/" className="mr-auto flex min-h-12 items-center gap-2 rounded-lg pr-2">
            <img src="/favicon.svg" alt="" width={32} height={32} />
            <span className="font-serif text-xl font-semibold tracking-tight">SARTHI-112</span>
          </Link>
          <label className="sr-only" htmlFor="lang-select">
            {t('language')}
          </label>
          <select
            id="lang-select"
            value={lang}
            onChange={(e) => setLang(e.target.value as Lang)}
            className="min-h-12 rounded-lg border border-line bg-surface px-2 text-base"
          >
            {LANGS.map((l) => (
              <option key={l.code} value={l.code} lang={l.code}>
                {l.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={toggleLarge}
            aria-pressed={large}
            aria-label={t('largeText')}
            className="grid size-12 place-items-center rounded-lg border border-line bg-surface"
          >
            <Type aria-hidden="true" className="size-5" />
          </button>
          <button
            type="button"
            onClick={toggleDark}
            aria-pressed={dark}
            aria-label={t('darkMode')}
            className="grid size-12 place-items-center rounded-lg border border-line bg-surface"
          >
            {dark ? <Sun aria-hidden="true" className="size-5" /> : <Moon aria-hidden="true" className="size-5" />}
          </button>
          <Link
            to="/offline"
            className="inline-flex min-h-12 items-center gap-1 rounded-lg px-2 text-sm font-semibold underline-offset-4 hover:underline"
          >
            <WifiOff aria-hidden="true" className="size-4" />
            {OFFLINE_LINK_LABEL[lang]}
          </Link>
          <Call112 />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-4 pb-16 pt-6 outline-none">
        {children}
      </main>
      <footer className="mx-auto max-w-5xl px-4 pb-8 text-sm text-ink-soft">
        <p>{t('notDispatch')}</p>
        <p className="mt-1 font-serif italic">{t('principle')}</p>
      </footer>
    </>
  )
}

export function Layout() {
  return (
    <Shell>
      <Outlet />
    </Shell>
  )
}

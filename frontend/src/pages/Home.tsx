import { FileSearch, Megaphone, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useI18n } from '@/lib/i18n'

export default function Home() {
  const { t } = useI18n()
  return (
    <section aria-labelledby="home-title" className="grid gap-8 py-6">
      <div className="grid gap-4">
        <p className="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-seal">
          <ShieldCheck aria-hidden="true" className="size-4" /> {t('tagline')}
        </p>
        <h1 id="home-title" className="max-w-3xl font-serif text-4xl font-semibold leading-tight sm:text-5xl">
          {t('heroTitle')}
        </h1>
        <p className="max-w-2xl text-lg text-ink-soft">{t('heroBody')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link
          to="/check"
          className="certificate flex min-h-24 items-center gap-4 rounded-[var(--radius-card)] p-5 text-xl font-semibold hover:bg-paper-deep"
        >
          <FileSearch aria-hidden="true" className="size-8 shrink-0 text-seal" />
          {t('checkCta')}
        </Link>
        <Link
          to="/witness"
          className="certificate flex min-h-24 items-center gap-4 rounded-[var(--radius-card)] p-5 text-xl font-semibold hover:bg-paper-deep"
        >
          <Megaphone aria-hidden="true" className="size-8 shrink-0 text-sos" />
          {t('witnessCta')}
        </Link>
      </div>
      <p className="text-base text-ink-soft">{t('privacy')}</p>
    </section>
  )
}

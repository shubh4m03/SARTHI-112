import { useI18n } from '@/lib/i18n'

export function MatchReason({ code }: { code: string }) {
  const { tk } = useI18n()
  const [key, arg] = code.split(':', 2)
  const label = tk(`match_${key}`, key)
  return (
    <li className="border-b border-rule py-2">
      {label}
      {arg && key === 'gps_inside' && <span className="font-mono text-sm"> ({arg} km)</span>}
      {arg && key !== 'gps_inside' && <span lang="en" className="font-mono text-sm"> ({arg})</span>}
    </li>
  )
}

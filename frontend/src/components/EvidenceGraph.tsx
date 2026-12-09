import { useState, type CSSProperties } from 'react'
import type { HistoryEntry, MsgType } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'

const COLOR: Record<MsgType, string> = {
  Alert: 'text-seal',
  Update: 'text-st-user',
  Cancel: 'text-st-cancelled',
}

const GAP = 120
const R = 15
const PAD = 48
const Y = 34

/**
 * Alert → Update → Cancel chain drawn as nodes on a line. Decorative only: aria-hidden, the
 * history list beside it carries the same facts for everyone. A message that arrives while the
 * card is open draws in, and a pulse travels along the edge that leads to it.
 */
export function EvidenceGraph({ history }: { history: HistoryEntry[] }) {
  const { tk } = useI18n()
  const reduced = useReducedMotion()
  const [initial] = useState(() => new Set(history.map((h) => h.identifier)))
  const x = (i: number) => PAD + i * GAP
  const width = PAD * 2 + GAP * Math.max(0, history.length - 1)
  const isNew = (h: HistoryEntry) => !reduced && !initial.has(h.identifier)

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-testid="evidence-graph"
      data-motion={reduced ? 'static' : 'animated'}
      viewBox={`0 0 ${width} 76`}
      width={width}
      height={76}
      className="h-auto max-w-full"
    >
      {history.slice(1).map((h, j) => {
        const from = x(j) + R
        const len = GAP - 2 * R
        const fresh = isNew(h)
        return (
          <g key={`e-${h.identifier}`} className={COLOR[h.msg_type]}>
            <line
              x1={from}
              y1={Y}
              x2={from + len}
              y2={Y}
              stroke="currentColor"
              strokeWidth="2"
              strokeDasharray={h.valid ? undefined : '4 4'}
              pathLength={h.valid ? 1 : undefined}
              className={fresh && h.valid ? 'graph-edge-in' : undefined}
            />
            {fresh && (
              <circle
                cx={from}
                cy={Y}
                r="5"
                fill="currentColor"
                className="graph-pulse"
                data-testid="graph-pulse"
                style={{ '--len': `${len}px` } as CSSProperties}
              />
            )}
          </g>
        )
      })}
      {history.map((h, i) => (
        <g
          key={h.identifier}
          className={cn(COLOR[h.msg_type], !h.valid && 'opacity-50', isNew(h) && 'graph-node-in')}
          data-new={isNew(h) || undefined}
        >
          <circle
            cx={x(i)}
            cy={Y}
            r={R}
            fill="var(--color-surface)"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeDasharray={h.valid ? undefined : '4 3'}
          />
          {h.msg_type === 'Cancel' ? (
            <path d={`M${x(i) - 6} ${Y - 6}l12 12m0 -12l-12 12`} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          ) : (
            <circle cx={x(i)} cy={Y} r={h.msg_type === 'Alert' ? 5 : 3.5} fill="currentColor" />
          )}
          <text x={x(i)} y={Y + R + 18} textAnchor="middle" fontSize="12" fontWeight="600" fill="currentColor">
            {tk(`graph_${h.msg_type}`, h.msg_type)}
          </text>
        </g>
      ))}
    </svg>
  )
}

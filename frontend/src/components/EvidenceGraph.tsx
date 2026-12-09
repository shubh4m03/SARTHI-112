import { useState, type CSSProperties } from 'react'
import type { HistoryEntry, MsgType } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { useReducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'

// Signal colours mean status: the alert as issued, its update, its revocation.
const COLOR: Record<MsgType, string> = {
  Alert: 'text-st-verified',
  Update: 'text-st-corroborated',
  Cancel: 'text-st-revoked',
}

const GAP = 120
const R = 15
const PAD = 48
const Y = 34

/**
 * Alert → Update → Cancel chain drawn as square stamps on a ruled line. Decorative only: aria-hidden, the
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
          <rect
            x={x(i) - R}
            y={Y - R}
            width={R * 2}
            height={R * 2}
            fill="var(--color-surface)"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray={h.valid ? undefined : '4 3'}
          />
          {h.msg_type === 'Cancel' ? (
            <path d={`M${x(i) - 6} ${Y - 6}l12 12m0 -12l-12 12`} stroke="currentColor" strokeWidth="2.5" strokeLinecap="square" />
          ) : h.msg_type === 'Update' ? (
            <path d={`M${x(i) - 7} ${Y}h12m-5 -5l5 5l-5 5`} fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="square" />
          ) : (
            <rect x={x(i) - 4.5} y={Y - 4.5} width={9} height={9} fill="currentColor" />
          )}
          <text
            x={x(i)}
            y={Y + R + 18}
            textAnchor="middle"
            fontSize="11"
            fontWeight="500"
            letterSpacing="0.08em"
            fill="currentColor"
            style={{ fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}
          >
            {tk(`graph_${h.msg_type}`, h.msg_type)}
          </text>
        </g>
      ))}
    </svg>
  )
}

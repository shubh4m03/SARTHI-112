import type { CardView } from '@/lib/api'

export function makeCard(overrides: Partial<CardView> = {}): CardView {
  return {
    id: 'abc123def456ghij',
    kind: 'check',
    created_at: '2026-12-09T10:00:00Z',
    expire_at: '2026-12-10T10:00:00Z',
    verdict: 'OFFICIAL_ACTIVE',
    risk: {
      action: 'FOLLOW_OFFICIAL',
      tone: 'urgent',
      share_ok: true,
      reasons: ['official_active', 'call_112_if_danger'],
      call_112: 'tel:112',
    },
    official: {
      chain_id: 'pb-flood-ludhiana',
      state: 'ACTIVE',
      sender: 'Punjab SDMA (demo sample)',
      event: 'Flood',
      hazard: 'FLOOD',
      severity: 'Severe',
      headline: 'Flood warning: Sutlej rising near Ludhiana',
      description: 'Water level rising.',
      instruction: 'Move to higher ground.',
      area_desc: 'Ludhiana district',
      effective: '2026-12-09T07:00:00Z',
      expires: '2026-12-10T07:00:00Z',
      changed_at: '2026-12-09T07:00:00Z',
      version: 1,
      demo_sample: true,
      history: [
        {
          identifier: 'IN-PSDMA-FLD-0001',
          msg_type: 'Alert',
          sent: '2026-12-09T07:00:00Z',
          headline: 'Flood warning: Sutlej rising near Ludhiana',
          severity: 'Severe',
          valid: true,
        },
      ],
    },
    claim_fields: [
      {
        field: 'hazard',
        claim: 'FLOOD',
        status: 'VERIFIED',
        sources: ['text', 'registry'],
        reason: 'Matches the official alert.',
        evidence: {},
      },
      {
        field: 'claimed_source',
        claim: '',
        status: 'MISSING',
        sources: [],
        reason: 'The message does not say who issued it.',
        evidence: {},
      },
    ],
    match_reasons: ['hazard_match', 'place_match:Ludhiana'],
    warnings: [],
    witness: null,
    ai: null,
    call_112: 'tel:112',
    ...overrides,
  }
}

export function cancelledCard(): CardView {
  const base = makeCard()
  return makeCard({
    verdict: 'OFFICIAL_CANCELLED',
    risk: { ...base.risk!, action: 'STAND_DOWN', tone: 'calm', share_ok: false, reasons: ['official_cancelled', 'call_112_if_danger'] },
    official: {
      ...base.official!,
      state: 'CANCELLED',
      version: 2,
      headline: 'Cancelled: Flood warning',
      instruction: 'River receding.',
      history: [
        ...base.official!.history,
        {
          identifier: 'IN-PSDMA-FLD-0001-v2',
          msg_type: 'Cancel',
          sent: '2026-12-09T11:00:00Z',
          headline: 'Cancelled: Flood warning',
          severity: 'Severe',
          valid: true,
        },
      ],
    },
  })
}

export function jsonResponse(body: unknown, init: { status?: number; etag?: string } = {}) {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json', ...(init.etag ? { ETag: init.etag } : {}) },
  })
}

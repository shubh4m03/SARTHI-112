"""Shareable cards: ids, the public view (derived on every read) and its ETag."""

import hashlib
import secrets
from datetime import datetime

from app.domain.registry import derive_status, history
from app.domain.risk_policy import VERDICT_FOR_STATE, risk_policy
from app.schemas import (
    AlertChain,
    CardView,
    ChainState,
    ChainStatus,
    OfficialView,
    StoredCard,
    Verdict,
)


def new_card_id() -> tuple[str, str]:
    """Return (share id, storage key). Only the hash is stored."""
    card_id = secrets.token_urlsafe(16)
    return card_id, hash_card_id(card_id)


def hash_card_id(card_id: str) -> str:
    return hashlib.sha256(card_id.encode()).hexdigest()


def official_view(chain: AlertChain, status: ChainStatus, now: datetime) -> OfficialView:
    cur = status.current
    # A cancellation's own words replace what the alert said; severity/area stay for context.
    words = status.cancel or cur
    return OfficialView(
        chain_id=chain.chain_id,
        state=status.state,
        sender=cur.sender,
        event=cur.event,
        hazard=cur.hazard,
        severity=cur.severity,
        headline=words.headline,
        description=words.description,
        instruction=words.instruction,
        area_desc=cur.area_desc,
        effective=cur.effective,
        expires=cur.expires,
        changed_at=status.changed_at,
        version=status.version,
        demo_sample=status.demo_sample,
        history=history(chain, now),
    )


def build_view(
    card_id: str, stored: StoredCard, chain: AlertChain | None, now: datetime
) -> CardView:
    view = CardView(
        id=card_id,
        kind=stored.kind,
        created_at=stored.created_at,
        expire_at=stored.expire_at,
        witness=stored.witness,
    )
    snap = stored.check
    if snap is None:
        return view
    status = derive_status(chain, now) if chain is not None else None
    if (
        status is not None
        and status.state in (ChainState.CANCELLED, ChainState.EXPIRED)
        and "hazard_match" not in snap.match_reasons
    ):
        # Safety: a cancelled/expired alert about a *related* hazard (dam release vs rain)
        # must never tell someone to stand down. Only an exact hazard match can.
        status, chain = None, None
    if snap.fail_closed:
        verdict = Verdict.CANNOT_CHECK
    elif status is None:
        verdict = Verdict.NO_OFFICIAL_MATCH
    else:
        verdict = VERDICT_FOR_STATE[status.state]
    warnings = list(snap.warnings)
    view.verdict = verdict
    view.risk = risk_policy(
        verdict,
        status.current.severity if status else None,
        forward_pressure="forward_pressure" in warnings,
        suspicious="suspicious_text_ignored" in warnings,
    )
    view.official = official_view(chain, status, now) if chain is not None and status else None
    view.claim_fields = snap.claim_fields
    view.match_reasons = snap.match_reasons if status else []
    view.warnings = warnings
    return view


def etag_for(view: CardView) -> str:
    body = view.model_dump_json().encode()
    return '"' + hashlib.sha256(body).hexdigest()[:32] + '"'

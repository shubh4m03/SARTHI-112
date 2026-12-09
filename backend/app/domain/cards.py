"""Shareable cards: ids, the public view (derived on every read) and its ETag."""

import hashlib
import secrets
from datetime import datetime

from app.domain.registry import derive_status, history
from app.domain.risk_policy import LIVE_VERDICTS, VERDICT_FOR_STATE, risk_policy
from app.schemas import (
    AlertChain,
    CardView,
    ChainState,
    ChainStatus,
    OfficialView,
    StoredCard,
    Verdict,
    VerificationCheck,
)

CONTRADICTS_REASON = "No official message lifts this. The official alert is still in force."
NO_LONGER_REASON = "The official alert has changed since. Follow the official status below."


def new_card_id() -> tuple[str, str]:
    """Return (share id, storage key). Only the hash is stored."""
    card_id = secrets.token_urlsafe(16)
    return card_id, hash_card_id(card_id)


def hash_card_id(card_id: str) -> str:
    """Return the SHA-256 hex digest of a share id (the key cards are stored under)."""
    return hashlib.sha256(card_id.encode()).hexdigest()


def official_view(chain: AlertChain, status: ChainStatus, now: datetime) -> OfficialView:
    """Build the public view of an alert chain's derived status, including its history."""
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
    """Derive a card's public view from its stored snapshot and the chain's status now.

    Args:
        card_id: Public share id returned as the view's id.
        stored: Stored card (witness report and/or check snapshot).
        chain: Matched alert chain, or None when the check matched nothing.
        now: Clock used to derive the chain's current state.

    Returns:
        The card view with verdict, risk decision and official status recomputed.
    """
    view = CardView(
        id=card_id,
        kind=stored.kind,
        created_at=stored.created_at,
        expire_at=stored.expire_at,
        witness=stored.witness,
        ai=stored.witness.ai if stored.witness else None,
    )
    snap = stored.check
    if snap is None:
        return view
    view.ai = snap.ai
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
    # A "lifted / all clear" forward contradicts the alert only while the alert is live.
    contradicts = verdict in LIVE_VERDICTS and any(
        f.field == "direction" for f in snap.claim_fields
    )
    view.verdict = verdict
    view.risk = risk_policy(
        verdict,
        status.current.severity if status else None,
        forward_pressure="forward_pressure" in warnings,
        suspicious="suspicious_text_ignored" in warnings,
        contradicts_official=contradicts,
    )
    view.official = official_view(chain, status, now) if chain is not None and status else None
    view.claim_fields = [_direction_now(f, contradicts) for f in snap.claim_fields]
    view.match_reasons = snap.match_reasons if status else []
    view.warnings = warnings
    return view


def _direction_now(field: VerificationCheck, contradicts: bool) -> VerificationCheck:
    """The stored contradiction reason is only true while the alert is live."""
    if field.field != "direction" or contradicts:
        return field
    return field.model_copy(update={"reason": NO_LONGER_REASON})


def etag_for(view: CardView) -> str:
    """Return a strong ETag (quoted, 32 hex chars) for the serialized view."""
    body = view.model_dump_json().encode()
    return '"' + hashlib.sha256(body).hexdigest()[:32] + '"'

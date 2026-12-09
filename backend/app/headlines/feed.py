"""Headline status, derived on every read from the linked alert chain and the clock."""

import hashlib
import json
from datetime import datetime
from typing import Any

from app.domain.registry import derive_status
from app.headlines.models import (
    ConsoleHeadlineView,
    Headline,
    HeadlinePriority,
    HeadlineStatus,
    HeadlineView,
    Moderation,
    ReplacedBy,
)
from app.repo.base import IST
from app.schemas import AlertChain, ChainState

RANK = {
    HeadlinePriority.CRITICAL: 0,
    HeadlinePriority.HIGH: 1,
    HeadlinePriority.MEDIUM: 2,
    HeadlinePriority.LOW: 3,
}
EARLIER_MAX = 10


def derive(
    h: Headline, chain: AlertChain | None, now: datetime
) -> tuple[HeadlineStatus, ReplacedBy | None]:
    """Derive a headline's status (and replacement title if superseded) from chain and clock."""
    if now > h.expires_at:
        return HeadlineStatus.EXPIRED, None
    status = derive_status(chain, now) if chain is not None else None
    if status is not None:
        if status.state is ChainState.CANCELLED:
            return HeadlineStatus.REVOKED, None
        if h.linked_version is not None and status.version > h.linked_version:
            return HeadlineStatus.SUPERSEDED, ReplacedBy(title=status.current.headline[:120])
    return HeadlineStatus.VERIFIED, None


def to_view(
    h: Headline, chain: AlertChain | None, now: datetime, *, resolved: bool = False
) -> HeadlineView:
    """Build the public view of a headline with its derived status.

    Args:
        h: Stored headline.
        chain: Linked alert chain, or None if unlinked or missing.
        now: Clock used to derive status.
        resolved: Whether the reporter marked the source incident resolved.

    Returns:
        The public headline view; the source card id is never included.
    """
    status, replaced = derive(h, chain, now)
    return HeadlineView(
        id=h.id,
        kind=h.kind,
        title=h.title,
        summary=h.summary,
        locality_text=h.locality_text,
        incident_type=h.incident_type,
        priority=h.priority,
        status=status,
        replaced_by=replaced,
        # The source card's share id is never published (it would expose the full card).
        linked_card_id=None,
        approved_at=h.approved_at or h.submitted_at,
        expires_at=h.expires_at,
        authority_label=h.authority_label,
        simulated=h.simulated,
        resolved_by_reporter=resolved,
    )


def to_console_view(h: Headline, view: HeadlineView) -> ConsoleHeadlineView:
    """Extend a public view with the moderation fields shown in the console."""
    return ConsoleHeadlineView(
        **view.model_dump(),
        moderation=h.moderation,
        moderation_note=h.moderation_note,
        submitted_at=h.submitted_at,
        draft_checks=h.draft_checks,
    )


def is_today(moment: datetime | None, now: datetime) -> bool:
    """Return True if `moment` falls on the same IST calendar day as `now`."""
    return moment is not None and moment.astimezone(IST).date() == now.astimezone(IST).date()


def build_feed(views: list[tuple[Headline, HeadlineView]], now: datetime) -> dict[str, Any]:
    """Public feed: APPROVED only. Callers pass approved headlines with their derived views."""
    edition = sum(1 for h, _ in views if is_today(h.approved_at, now))
    live = [v for _, v in views if v.status is not HeadlineStatus.EXPIRED]
    verified = sorted(
        (v for v in live if v.status is HeadlineStatus.VERIFIED),
        key=lambda v: (RANK[v.priority], -v.approved_at.timestamp()),
    )
    stale = sorted(
        (v for v in live if v.status is not HeadlineStatus.VERIFIED),
        key=lambda v: -v.approved_at.timestamp(),
    )
    earlier = sorted(
        (
            v
            for h, v in views
            if v.status is HeadlineStatus.EXPIRED and is_today(h.approved_at, now)
        ),
        key=lambda v: -v.approved_at.timestamp(),
    )[:EARLIER_MAX]
    return {
        "edition": edition,
        "items": [v.model_dump(mode="json") for v in [*verified, *stale]],
        "earlier": [v.model_dump(mode="json") for v in earlier],
    }


def weak_etag(body: dict[str, Any]) -> str:
    """Return a weak ETag over the canonical (sorted, compact) JSON of `body`."""
    raw = json.dumps(body, sort_keys=True, separators=(",", ":")).encode()
    return 'W/"' + hashlib.sha256(raw).hexdigest()[:32] + '"'


def approved(headlines: list[Headline]) -> list[Headline]:
    """Return only the headlines whose moderation state is APPROVED."""
    return [h for h in headlines if h.moderation is Moderation.APPROVED]

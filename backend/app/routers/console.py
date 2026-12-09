"""Issuing-authority console: list alert chains, issue UPDATE or CANCEL. Bearer-token protected."""

from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException

from app.domain.cards import official_view
from app.domain.registry import derive_status
from app.domain.seed import seed_registry
from app.headlines.feed import approved, to_view
from app.headlines.models import HeadlineStatus, Moderation
from app.headlines.seed import seed_headlines
from app.repo import ChainConflict, Repo, get_repo, now_utc
from app.repo.base import IST
from app.schemas import (
    AlertChain,
    CapMessage,
    ChainState,
    ConsoleCancel,
    ConsoleUpdate,
    MsgType,
    OfficialView,
)
from app.security import require_console

router = APIRouter(prefix="/console", dependencies=[Depends(require_console)])


async def _load(repo: Repo, chain_id: str) -> AlertChain:
    chain = await repo.get_chain(chain_id)
    if chain is None:
        raise HTTPException(status_code=404, detail="Not found.")
    return chain


async def _append(repo: Repo, chain: AlertChain, msg: CapMessage) -> AlertChain:
    """Append `msg`, built from `chain`, only if no other action changed the chain meanwhile."""
    try:
        return await repo.append_message(chain.chain_id, msg, expected_count=len(chain.messages))
    except ChainConflict as exc:
        raise HTTPException(
            status_code=409, detail="The alert changed meanwhile. Reload and try again."
        ) from exc


def _view(chain: AlertChain) -> OfficialView:
    now = now_utc()
    status = derive_status(chain, now)
    if status is None:
        raise HTTPException(status_code=409, detail="Chain has no valid alert.")
    return official_view(chain, status, now)


@router.get("/whoami")
async def whoami() -> dict[str, str | bool]:
    """Token check for the desk's sign-in: 200 only with the right bearer token."""
    return {"ok": True, "role": "authority", "simulated": True}


def _start_of_ist_day(now: datetime) -> datetime:
    local = now.astimezone(IST)
    return local.replace(hour=0, minute=0, second=0, microsecond=0)


@router.get("/overview")
async def overview(repo: Repo = Depends(get_repo)) -> dict[str, int]:
    """Desk KPIs since midnight IST.

    Live bulletins, pending community reports, cards issued and alerts changed
    (UPDATE or CANCEL) since midnight IST.
    """
    now = now_utc()
    since = _start_of_ist_day(now)
    headlines = await repo.list_headlines()
    active = 0
    for h in approved(headlines):
        chain = await repo.get_chain(h.linked_chain_id) if h.linked_chain_id else None
        if to_view(h, chain, now).status is HeadlineStatus.VERIFIED:
            active += 1
    changed = sum(
        1
        for chain in await repo.list_chains()
        for m in chain.messages
        if m.msg_type is not MsgType.ALERT and since <= m.sent <= now
    )
    return {
        "active_bulletins": active,
        "pending_reports": sum(
            1 for h in headlines if h.moderation is Moderation.PENDING and h.expires_at > now
        ),
        "cards_today": await repo.count_cards_since(since, now),
        "changed_today": changed,
    }


@router.get("/chains")
async def list_chains(repo: Repo = Depends(get_repo)) -> list[OfficialView]:
    """Every chain with a valid alert, most recently changed first."""
    now = now_utc()
    views = []
    for chain in await repo.list_chains():
        status = derive_status(chain, now)
        if status is not None:
            views.append(official_view(chain, status, now))
    return sorted(views, key=lambda v: v.changed_at, reverse=True)


@router.post("/chains/{chain_id}/update")
async def update_chain(
    chain_id: str, body: ConsoleUpdate, repo: Repo = Depends(get_repo)
) -> OfficialView:
    """Issue an UPDATE for a live alert, optionally extending its expiry."""
    chain = await _load(repo, chain_id)
    now = now_utc()
    status = derive_status(chain, now)
    if status is None or status.state is ChainState.CANCELLED:
        raise HTTPException(status_code=409, detail="Alert is cancelled.")
    cur = status.current
    expires = max(cur.expires, now) + timedelta(hours=body.extend_hours or 0)
    if expires <= now:
        expires = now + timedelta(hours=6)
    msg = cur.model_copy(
        update={
            "identifier": f"{status.original.identifier}-v{len(chain.messages) + 1}",
            "sent": now,
            "msg_type": MsgType.UPDATE,
            "references": cur.identifier,
            "effective": now,
            "expires": expires,
            **body.model_dump(exclude_none=True, exclude={"extend_hours"}),
        }
    )
    return _view(await _append(repo, chain, msg))


@router.post("/chains/{chain_id}/cancel")
async def cancel_chain(
    chain_id: str, body: ConsoleCancel, repo: Repo = Depends(get_repo)
) -> OfficialView:
    """Issue a CANCEL for an alert that is not already cancelled."""
    chain = await _load(repo, chain_id)
    now = now_utc()
    status = derive_status(chain, now)
    if status is None or status.state is ChainState.CANCELLED:
        raise HTTPException(status_code=409, detail="Alert is already cancelled.")
    cur = status.current
    msg = cur.model_copy(
        update={
            "identifier": f"{status.original.identifier}-v{len(chain.messages) + 1}",
            "sent": now,
            "msg_type": MsgType.CANCEL,
            "references": cur.identifier,
            "headline": f"Cancelled: {status.original.headline}",
            "instruction": body.note,
            "effective": now,
        }
    )
    return _view(await _append(repo, chain, msg))


@router.post("/reset")
async def reset(repo: Repo = Depends(get_repo)) -> dict[str, int]:
    """Restore the demo sample registry (for repeatable demos)."""
    now = now_utc()
    chains = await seed_registry(repo, now, force=True)
    await seed_headlines(repo, now, force=True)
    return {"chains": chains}

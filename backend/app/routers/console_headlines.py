"""Console moderation of Live Bulletin headlines. Bearer-token protected (CONSOLE_ADMIN_TOKEN)."""

import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Response

from app.domain.registry import derive_status
from app.headlines.feed import to_console_view, to_view
from app.headlines.models import (
    DEMO_AUTHORITY,
    TITLE_MAX,
    ApproveRequest,
    ConsoleHeadlineView,
    CreateRequest,
    Headline,
    HeadlineKind,
    HeadlineView,
    Moderation,
    ModerationEntry,
    RejectRequest,
)
from app.repo import Repo, get_repo, now_utc
from app.routers.headlines import views_for
from app.security import require_console

router = APIRouter(prefix="/console", dependencies=[Depends(require_console)])
SIMULATED_PREFIX = "SIMULATED: "


def simulated_title(title: str) -> str:
    """Every desk-published title starts with "SIMULATED: " (added once, never removable)."""
    rest = title.strip()
    if rest.upper().startswith("SIMULATED:"):
        rest = rest[len("SIMULATED:") :].strip()
    if not rest:
        raise HTTPException(status_code=422, detail="Invalid request.")
    return (SIMULATED_PREFIX + rest)[:TITLE_MAX].rstrip()


async def _log(repo: Repo, action: str, headline_id: str) -> None:
    await repo.append_moderation(
        ModerationEntry.model_validate(
            {
                "action": action,
                "headline_id": headline_id,
                "at": now_utc(),
                "authority_label": DEMO_AUTHORITY,
            }
        )
    )


async def _load(repo: Repo, headline_id: str) -> Headline:
    h = await repo.get_headline(headline_id)
    if h is None:
        raise HTTPException(status_code=404, detail="Not found.")
    return h


async def _view(repo: Repo, h: Headline) -> HeadlineView:
    chain = await repo.get_chain(h.linked_chain_id) if h.linked_chain_id else None
    return to_view(h, chain, now_utc())


@router.get("/headlines")
async def list_headlines(
    moderation: Moderation = Moderation.PENDING, repo: Repo = Depends(get_repo)
) -> dict[str, list[ConsoleHeadlineView]]:
    """Headlines in one moderation state (pending by default), newest first."""
    rows = [h for h in await repo.list_headlines() if h.moderation is moderation]
    rows.sort(key=lambda h: h.submitted_at, reverse=True)
    return {"items": [to_console_view(h, v) for h, v in await views_for(repo, rows)]}


@router.post("/headlines/{headline_id}/approve")
async def approve(
    headline_id: str, body: ApproveRequest | None = None, repo: Repo = Depends(get_repo)
) -> HeadlineView:
    """Approve a pending headline, publishing it for its chosen number of minutes."""
    h = await _load(repo, headline_id)
    if h.moderation is not Moderation.PENDING:
        raise HTTPException(status_code=409, detail="Already moderated.")
    now = now_utc()
    minutes = (body or ApproveRequest()).expires_in_min
    h = h.model_copy(
        update={
            "moderation": Moderation.APPROVED,
            "approved_at": now,
            "expires_at": now + timedelta(minutes=minutes),
        }
    )
    await repo.put_headline(h)
    await _log(repo, "APPROVE", h.id)
    return await _view(repo, h)


@router.post("/headlines/{headline_id}/reject", status_code=204)
async def reject(headline_id: str, body: RejectRequest, repo: Repo = Depends(get_repo)) -> Response:
    """Reject a pending headline with an optional note."""
    h = await _load(repo, headline_id)
    if h.moderation is not Moderation.PENDING:
        raise HTTPException(status_code=409, detail="Already moderated.")
    h = h.model_copy(
        update={"moderation": Moderation.REJECTED, "moderation_note": body.note.strip() or None}
    )
    await repo.put_headline(h)
    await _log(repo, "REJECT", h.id)
    return Response(status_code=204)


@router.post("/headlines")
async def create(body: CreateRequest, repo: Repo = Depends(get_repo)) -> HeadlineView:
    """Publish an approved official headline, optionally linked to an alert chain."""
    now = now_utc()
    version = None
    if body.linked_chain_id:
        chain = await repo.get_chain(body.linked_chain_id)
        status = derive_status(chain, now) if chain is not None else None
        if status is None:
            raise HTTPException(status_code=404, detail="Not found.")
        version = status.version
    h = Headline(
        id=secrets.token_urlsafe(12),
        kind=HeadlineKind.OFFICIAL,
        title=simulated_title(body.title),
        summary=body.summary,
        locality_text=body.locality_text,
        incident_type=body.incident_type,
        priority=body.priority,
        moderation=Moderation.APPROVED,
        submitted_at=now,
        approved_at=now,
        expires_at=now + timedelta(minutes=body.expires_in_min),
        authority_label=DEMO_AUTHORITY,
        simulated=True,
        linked_chain_id=body.linked_chain_id,
        linked_version=version,
    )
    await repo.put_headline(h)
    await _log(repo, "CREATE", h.id)
    return await _view(repo, h)

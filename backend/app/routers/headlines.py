"""Public Live Bulletin: GET /api/headlines (ETag / 304) and POST /api/headlines/submit."""

import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, Response

from app.domain.cards import hash_card_id
from app.headlines.draft import build_draft
from app.headlines.feed import approved, build_feed, to_view, weak_etag
from app.headlines.models import (
    DEMO_AUTHORITY,
    Headline,
    HeadlineKind,
    HeadlineView,
    Moderation,
    SubmitRequest,
)
from app.repo import Repo, get_repo, now_utc
from app.routers.cards import etag_matches
from app.schemas import AlertChain
from app.security import limiter

router = APIRouter()
PENDING_TTL_H = 24


async def views_for(repo: Repo, rows: list[Headline]) -> list[tuple[Headline, HeadlineView]]:
    """Pair each headline with its public view, fetching each linked chain once."""
    now = now_utc()
    chains: dict[str, AlertChain | None] = {}
    out = []
    for h in rows:
        chain = None
        if h.linked_chain_id:
            if h.linked_chain_id not in chains:
                chains[h.linked_chain_id] = await repo.get_chain(h.linked_chain_id)
            chain = chains[h.linked_chain_id]
        resolved = False
        if h.kind is HeadlineKind.COMMUNITY and h.linked_card_hash:
            card = await repo.get_card(h.linked_card_hash)
            resolved = card is not None and card.closed_at is not None
        out.append((h, to_view(h, chain, now, resolved=resolved)))
    return out


@router.get("/headlines", response_model=None)
async def list_headlines(request: Request, repo: Repo = Depends(get_repo)) -> Response:
    """The public feed of approved headlines; 304 when the client's ETag still matches."""
    rows = approved(await repo.list_headlines())
    body = build_feed(await views_for(repo, rows), now_utc())
    etag = weak_etag(body)
    headers = {"ETag": etag, "Cache-Control": "no-cache"}
    if etag_matches(request.headers.get("if-none-match"), etag):
        return Response(status_code=304, headers=headers)
    return JSONResponse(body, headers=headers)


@router.post("/headlines/submit", status_code=202)
@limiter.limit("3 per 10 minutes")
async def submit(
    request: Request, body: SubmitRequest, repo: Repo = Depends(get_repo)
) -> dict[str, str]:
    """Queue a rule-built draft from a stored Witness card for moderation. Never Gemini."""
    if not 10 <= len(body.card_id) <= 64:
        raise HTTPException(status_code=404, detail="Not found.")
    card_hash = hash_card_id(body.card_id)
    stored = await repo.get_card(card_hash)
    if stored is None or stored.kind != "witness" or stored.witness is None:
        raise HTTPException(status_code=404, detail="Not found.")
    title, summary, place, itype, priority, checks = build_draft(stored.witness)
    now = now_utc()
    headline = Headline(
        id=secrets.token_urlsafe(12),
        kind=HeadlineKind.COMMUNITY,
        title=title,
        summary=summary,
        locality_text=place,
        incident_type=itype,
        priority=priority,
        moderation=Moderation.PENDING,
        submitted_at=now,
        expires_at=now + timedelta(hours=PENDING_TTL_H),
        authority_label=DEMO_AUTHORITY,
        simulated=True,
        linked_card_hash=card_hash,
        draft_checks=checks,
    )
    if not await repo.add_headline_for_card(headline):
        raise HTTPException(status_code=409, detail="Already submitted.")
    return {"id": headline.id, "moderation": Moderation.PENDING.value}

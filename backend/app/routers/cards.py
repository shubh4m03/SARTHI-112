"""Public shared card: GET /api/cards/{id}, with ETag / 304 so polling is cheap."""

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, Response

from app.domain.cards import build_view, etag_for, hash_card_id
from app.repo import Repo, get_repo, now_utc

router = APIRouter()


def etag_matches(if_none_match: str | None, etag: str) -> bool:
    """Weak ETag comparison per RFC 9110.

    Proxies (e.g. Render's Cloudflare) may turn the ETag into W/"...", and clients may send a
    comma-separated list or "*".
    """
    if not if_none_match:
        return False
    if if_none_match.strip() == "*":
        return True
    bare = etag.removeprefix("W/")
    return any(tag.strip().removeprefix("W/") == bare for tag in if_none_match.split(","))


@router.get("/cards/{card_id}", response_model=None)
async def get_card(card_id: str, request: Request, repo: Repo = Depends(get_repo)) -> Response:
    """A shared card's current view; 304 when the client's ETag still matches, 404 if gone."""
    if not 10 <= len(card_id) <= 64:
        raise HTTPException(status_code=404, detail="Not found.")
    stored = await repo.get_card(hash_card_id(card_id))
    now = now_utc()
    if stored is None or stored.expire_at <= now:
        raise HTTPException(status_code=404, detail="Not found.")
    chain = None
    if stored.check and stored.check.chain_id:
        chain = await repo.get_chain(stored.check.chain_id)
    view = build_view(card_id, stored, chain, now)
    etag = etag_for(view)
    headers = {"ETag": etag, "Cache-Control": "no-cache"}
    if etag_matches(request.headers.get("if-none-match"), etag):
        return Response(status_code=304, headers=headers)
    return JSONResponse(view.model_dump(mode="json"), headers=headers)

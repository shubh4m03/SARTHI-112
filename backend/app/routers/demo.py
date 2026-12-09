"""Self-running revocation demo: POST /api/demo/start, GET /api/demo/{session_id} (ETag/304).

No sign-in, no Gemini, no background job: see app/services/demo.py.
"""

import re

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, Response

from app.headlines.feed import weak_etag
from app.repo import Repo, get_repo, now_utc
from app.routers.cards import etag_matches
from app.security import limiter
from app.services.demo import demo_view, start_demo

router = APIRouter()
SESSION_ID = re.compile(r"demo-[A-Za-z0-9_-]{8,32}")


@router.post("/demo/start", status_code=201)
@limiter.limit("5/minute")
async def start(request: Request, repo: Repo = Depends(get_repo)) -> dict[str, str]:
    """Start a self-running demo session and return its id."""
    return {"session_id": await start_demo(repo, now_utc())}


@router.get("/demo/{session_id}", response_model=None)
async def get_demo(session_id: str, request: Request, repo: Repo = Depends(get_repo)) -> Response:
    """A demo session's current view; 304 when the ETag still matches, 404 if unknown."""
    view = (
        await demo_view(repo, session_id, now_utc()) if SESSION_ID.fullmatch(session_id) else None
    )
    if view is None:
        raise HTTPException(status_code=404, detail="Not found.")
    body = view.model_dump(mode="json")
    # `now` changes every request; the ETag covers only what the page shows.
    etag = weak_etag({k: v for k, v in body.items() if k != "now"})
    headers = {"ETag": etag, "Cache-Control": "no-cache"}
    if etag_matches(request.headers.get("if-none-match"), etag):
        return Response(status_code=304, headers=headers)
    return JSONResponse(body, headers=headers)

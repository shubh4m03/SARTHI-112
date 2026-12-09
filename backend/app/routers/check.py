"""Check mode: POST /api/check verifies a forwarded emergency message against official alerts."""

from fastapi import APIRouter, Depends, Request

from app.gemini import guard
from app.gemini.client import LLM, get_llm
from app.gemini.samples import get_sample
from app.repo import Repo, get_repo
from app.schemas import CheckRequest, CheckResponse, GeoPoint
from app.security import client_ip, limiter, validate_text
from app.services.check import run_check

router = APIRouter()


@router.post("/check")
@limiter.limit("10/minute")
async def check(
    request: Request,
    body: CheckRequest,
    llm: LLM = Depends(get_llm),
    repo: Repo = Depends(get_repo),
) -> CheckResponse:
    """Check a forwarded message (or a canned sample) against the alert registry."""
    guard.bind_client(client_ip(request))  # per-client Gemini allowance (hashed)
    # With a sample_id the server's canonical sample text is used and `text` is ignored.
    sample = get_sample(body.sample_id, "check") if body.sample_id else None
    text = sample.text if sample else validate_text(body.text)
    gps = (
        GeoPoint(lat=body.lat, lng=body.lng, accuracy_m=body.accuracy_m)
        if body.lat is not None and body.lng is not None
        else None
    )
    card, extraction = await run_check(llm, repo, text, gps, sample)
    return CheckResponse(card=card, extraction=extraction)

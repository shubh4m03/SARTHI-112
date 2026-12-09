"""Witness mode: transcribe, analyze, clarify, share."""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field

from app.gemini import guard
from app.gemini.client import LLM, get_llm
from app.gemini.samples import get_sample
from app.gemini.tasks import transcribe
from app.repo import Repo, get_repo
from app.schemas import (
    ClarifyRequest,
    ExtractionResult,
    GeoPoint,
    ImageAnalysis,
    IncidentCard,
    Transcript,
)
from app.security import (
    MAX_AUDIO_BYTES,
    MAX_IMAGE_BYTES,
    client_ip,
    limiter,
    sanitize_image,
    validate_audio,
    validate_text,
)
from app.services import witness

router = APIRouter()


class AnalyzeResponse(BaseModel):
    """Result of witness analysis: extractions, the draft card and a signed analysis token."""

    extraction: ExtractionResult | None
    image_analysis: ImageAnalysis | None
    card: IncidentCard
    analysis_token: str


class ClarifyResponse(BaseModel):
    """The card after a clarifying answer, with a refreshed analysis token."""

    card: IncidentCard
    analysis_token: str


class ShareRequest(BaseModel):
    """Request to share the card held in an analysis token."""

    analysis_token: str = Field(max_length=20000)


async def _read_limited(upload: UploadFile, limit: int) -> bytes:
    data = await upload.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(status_code=413, detail="File is too large.")
    return data


def _parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


@router.post("/transcribe")
@limiter.limit("15/minute")
async def transcribe_audio(
    request: Request,
    audio: Annotated[UploadFile, File()],
    llm: LLM = Depends(get_llm),
) -> Transcript:
    """Transcribe an uploaded audio clip; 502 when nothing usable is heard."""
    guard.bind_client(client_ip(request))  # per-client Gemini allowance (hashed)
    data = validate_audio(await _read_limited(audio, MAX_AUDIO_BYTES))
    result = await transcribe(llm, data)
    if result.value is None:
        raise HTTPException(status_code=502, detail="Could not hear that. Please type instead.")
    return result.value


@router.post("/witness/analyze")
@limiter.limit("10/minute")
async def analyze(  # noqa: PLR0917  # FastAPI form fields map one-to-one to parameters
    request: Request,
    text: Annotated[str, Form(max_length=4000)] = "",
    image: Annotated[UploadFile | None, File()] = None,
    lat: Annotated[float | None, Form(ge=-90, le=90)] = None,
    lng: Annotated[float | None, Form(ge=-180, le=180)] = None,
    accuracy_m: Annotated[float | None, Form(ge=0)] = None,
    captured_at: Annotated[str | None, Form(max_length=40)] = None,
    exif_time: Annotated[str | None, Form(max_length=40)] = None,
    sample_id: Annotated[str | None, Form(max_length=40, pattern=r"^[a-z0-9-]+$")] = None,
    llm: LLM = Depends(get_llm),
    repo: Repo = Depends(get_repo),
) -> AnalyzeResponse:
    """Analyze a witness report (text and optional photo) into a draft incident card."""
    guard.bind_client(client_ip(request))  # per-client Gemini allowance (hashed)
    # With a sample_id the server's canonical sample text is used and `text` is ignored.
    sample = get_sample(sample_id, "witness") if sample_id else None
    clean = sample.text if sample else validate_text(text)
    jpeg = None
    if image is not None and image.filename:
        jpeg = sanitize_image(await _read_limited(image, MAX_IMAGE_BYTES))
    gps = (
        GeoPoint(lat=lat, lng=lng, accuracy_m=accuracy_m)
        if lat is not None and lng is not None
        else None
    )
    ex, img, card, token = await witness.analyze(
        llm, repo, clean, jpeg, gps, _parse_time(exif_time), _parse_time(captured_at), sample
    )
    return AnalyzeResponse(extraction=ex, image_analysis=img, card=card, analysis_token=token)


@router.post("/witness/clarify")
async def clarify(body: ClarifyRequest) -> ClarifyResponse:
    """Apply an answer to a clarifying question and return the updated card."""
    card, token = witness.clarify(body.analysis_token, body.question_id, body.answer)
    return ClarifyResponse(card=card, analysis_token=token)


@router.post("/witness/share")
@limiter.limit("10/minute")
async def share(
    request: Request, body: ShareRequest, repo: Repo = Depends(get_repo)
) -> dict[str, str]:
    """Store the analyzed card and return its share id."""
    return {"card_id": await witness.share(repo, body.analysis_token)}

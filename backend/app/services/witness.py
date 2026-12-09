"""Witness mode: report -> Gemini (extract || vision) -> checks -> rules -> card.

Follow-up calls (clarify, share) are stateless: the verified state travels in an HMAC-signed,
expiring `analysis_token`, so nothing about the report is stored until the user shares.
"""

import asyncio
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from fastapi import HTTPException

from app.config import get_settings
from app.domain.cards import new_card_id
from app.gemini.client import LLM
from app.gemini.samples import Sample, busy_fallback, witness_fixture, witness_recorded
from app.gemini.tasks import analyze_image, extract_incident
from app.repo import Repo, now_utc
from app.rules.card import build_incident_card, by_field, clarifying_question
from app.schemas import (
    AiMeta,
    ExtractionResult,
    GeoPoint,
    ImageAnalysis,
    IncidentCard,
    Status,
    StoredCard,
    VerificationCheck,
)
from app.security import sign_payload, verify_payload
from app.verify.engine import provenance_warnings, run_checks


@dataclass
class State:
    """Verified witness state carried between calls inside the signed analysis token."""

    checks: list[VerificationCheck]
    gps: GeoPoint | None
    warnings: list[str]
    asked: set[str]
    ai: AiMeta | None


def _token(st: State) -> str:
    return sign_payload(
        {
            "checks": [c.model_dump(mode="json") for c in st.checks],
            "location": st.gps.model_dump() if st.gps else None,
            "warnings": st.warnings,
            "asked": sorted(st.asked),
            "ai": st.ai.model_dump(mode="json") if st.ai else None,
        }
    )


def _state(token: str) -> State:
    p: dict[str, Any] = verify_payload(token)
    return State(
        checks=[VerificationCheck.model_validate(c) for c in p["checks"]],
        gps=GeoPoint.model_validate(p["location"]) if p["location"] else None,
        warnings=list(p["warnings"]),
        asked=set(p["asked"]),
        ai=AiMeta.model_validate(p["ai"]) if p.get("ai") else None,
    )


def _card(st: State, now: datetime) -> IncidentCard:
    card = build_incident_card(st.checks, st.gps, st.warnings, st.asked, now)
    card.ai = st.ai
    return card


async def _given[T](value: T) -> T:
    return value


async def analyze(  # noqa: PLR0917  # mirrors the witness form fields
    llm: LLM,
    repo: Repo,
    text: str,
    image: bytes | None,
    gps: GeoPoint | None,
    exif_time: datetime | None,
    captured_at: datetime | None,
    sample: Sample | None = None,
) -> tuple[ExtractionResult | None, ImageAnalysis | None, IncidentCard, str]:
    """Analyse a witness report: extract text and image concurrently, run checks, build a card.

    Args:
        llm: Gemini client for extraction and vision.
        repo: Storage for alert chains and demo fixtures.
        text: The report text (replaced by the sample's text when `sample` is given).
        image: Optional photo bytes.
        gps: The reporter's location, if shared.
        exif_time: Capture time from the photo's EXIF data, if any.
        captured_at: Capture time reported by the client, if any.
        sample: A demo sample to run instead of user input.

    Returns:
        The text extraction (None on failure), the image analysis (None if absent or failed),
        the incident card, and the signed analysis token for follow-up calls.
    """
    # A demo sample: the server's own canonical text; its recorded fixture when preferred.
    if sample is not None:
        text = sample.text
    fixture = await witness_fixture(sample, repo) if sample else None
    # Extraction and vision run concurrently; vision never sees the user's words.
    ex_out, img_out = await asyncio.gather(
        _given(fixture) if fixture else extract_incident(llm, text),
        analyze_image(llm, image) if image else _given(None),
    )
    ex_out = busy_fallback(ex_out, sample, witness_recorded)
    ex = ex_out.value
    img = img_out.value if img_out else None
    warnings: list[str] = []
    if ex is None:
        warnings.append("analysis_failed")  # fail closed: generic card, every field MISSING
    if image and img is None:
        warnings.append("photo_not_analysed")
    now = now_utc()
    checks, check_warnings = await run_checks(
        ex or ExtractionResult(),
        text if ex else "",
        img if ex else None,
        gps,
        await repo.list_chains(),
        now,
    )
    warnings += check_warnings + provenance_warnings(img, exif_time, captured_at)
    st = State(checks, gps, warnings, set(), ex_out.ai)
    return ex, img, _card(st, now), _token(st)


def apply_answer(checks: list[VerificationCheck], question_id: str, answer: str) -> None:
    """Update the checked field a clarifying question was about, in place.

    Args:
        checks: The current verification checks.
        question_id: The answered question's id (e.g. `location_conflict`, `condition:SMOKE`).
        answer: `yes` confirms the field, `no` drops or replaces it, `not_sure` changes nothing.
    """
    f = by_field(checks)
    kind, _, code = question_id.partition(":")
    field = {
        "location_conflict": "location",
        "location_unconfirmed": "location",
        "type_conflict": "incident_type",
        "type_unconfirmed": "incident_type",
        "people_partial": "people_involved",
        "people_unconfirmed": "people_involved",
        "condition": f"condition:{code}",
    }.get(kind if code else question_id)
    c = f.get(field or "")
    if c is None or answer == "not_sure":
        return
    if answer == "yes":
        c.status = Status.USER_CONFIRMED
        c.sources = [*c.sources, "user"]
        c.reason = "You confirmed this."
        return
    # answer == "no"
    if field == "location":
        c.evidence["place"] = None
        gps = c.evidence.get("gps")
        c.status = Status.VERIFIED if gps else Status.MISSING
        c.sources = ["gps"] if gps else []
        c.reason = "Using your phone's GPS instead." if gps else "Place not confirmed."
    elif field == "incident_type" and c.evidence.get("image_value"):
        # The user denied their own words. The photo's reading is kept as a hint only:
        # one source, not grounded, so it stays out of the script and priority.
        c.evidence["value"] = c.evidence["image_value"]
        c.evidence["grounded"] = False
        c.claim = str(c.evidence["image_value"])
        c.status, c.sources = Status.UNCONFIRMED, ["image"]
        c.reason = "You said this was not right. The photo suggests this instead."
    elif field == "people_involved" and c.evidence.get("image_min") is not None:
        c.evidence["value"] = c.evidence["image_min"]
        c.evidence["grounded"] = False
        c.claim = str(c.evidence["image_min"])
        c.status, c.sources = Status.UNCONFIRMED, ["image"]
        c.reason = "You said this was not right. The photo shows at least this many."
    else:
        if not str(field).startswith("condition:"):
            c.evidence["value"] = None
        c.evidence["grounded"] = False
        c.status, c.reason = Status.MISSING, "You said this is not right, so it is removed."


def clarify(token: str, question_id: str, answer: str) -> tuple[IncidentCard, str]:
    """Apply an answer to the open clarifying question; return the new card and token.

    Raises:
        HTTPException: 409 if `question_id` is not the currently open question.
    """
    st = _state(token)
    pending = clarifying_question(st.checks, st.asked)
    if pending is None or pending.id != question_id:
        raise HTTPException(status_code=409, detail="That question is no longer open.")
    apply_answer(st.checks, question_id, answer)
    st.asked.add(question_id)
    return _card(st, now_utc()), _token(st)


async def share(repo: Repo, token: str) -> str:
    """Store the token's card for responders (without its open question); return its id."""
    st = _state(token)
    now = now_utc()
    card = _card(st, now)
    card.clarifying_question = None  # responders see facts, not the caller's open questions
    card_id, id_hash = new_card_id()
    await repo.put_card(
        StoredCard(
            id_hash=id_hash,
            kind="witness",
            created_at=now,
            expire_at=now + timedelta(hours=get_settings().card_ttl_hours),
            witness=card,
        )
    )
    return card_id

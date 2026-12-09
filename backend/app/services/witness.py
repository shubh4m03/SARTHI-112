"""Witness mode: report -> Gemini (extract || vision) -> checks -> rules -> card.

Follow-up calls (clarify, share) are stateless: the verified state travels in an HMAC-signed,
expiring `analysis_token`, so nothing about the report is stored until the user shares.
"""

import asyncio
from datetime import datetime, timedelta
from typing import Any

from fastapi import HTTPException

from app.config import get_settings
from app.domain.cards import new_card_id
from app.gemini.client import LLM
from app.gemini.tasks import analyze_image, extract_incident
from app.repo import Repo, now_utc
from app.rules.card import build_incident_card, by_field, clarifying_question
from app.schemas import (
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


def _token(
    checks: list[VerificationCheck], gps: GeoPoint | None, warnings: list[str], asked: set[str]
) -> str:
    return sign_payload(
        {
            "checks": [c.model_dump(mode="json") for c in checks],
            "location": gps.model_dump() if gps else None,
            "warnings": warnings,
            "asked": sorted(asked),
        }
    )


def _state(token: str) -> tuple[list[VerificationCheck], GeoPoint | None, list[str], set[str]]:
    p: dict[str, Any] = verify_payload(token)
    checks = [VerificationCheck.model_validate(c) for c in p["checks"]]
    gps = GeoPoint.model_validate(p["location"]) if p["location"] else None
    return checks, gps, list(p["warnings"]), set(p["asked"])


async def analyze(
    llm: LLM,
    repo: Repo,
    text: str,
    image: bytes | None,
    gps: GeoPoint | None,
    exif_time: datetime | None,
    captured_at: datetime | None,
) -> tuple[ExtractionResult | None, ImageAnalysis | None, IncidentCard, str]:
    # Extraction and vision run concurrently; vision never sees the user's words.
    ex, img = await asyncio.gather(
        extract_incident(llm, text),
        analyze_image(llm, image) if image else asyncio.sleep(0, result=None),
    )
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
    card = build_incident_card(checks, gps, warnings, set(), now)
    return ex, img, card, _token(checks, gps, warnings, set())


def apply_answer(checks: list[VerificationCheck], question_id: str, answer: str) -> None:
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
    checks, gps, warnings, asked = _state(token)
    pending = clarifying_question(checks, asked)
    if pending is None or pending.id != question_id:
        raise HTTPException(status_code=409, detail="That question is no longer open.")
    apply_answer(checks, question_id, answer)
    asked.add(question_id)
    card = build_incident_card(checks, gps, warnings, asked, now_utc())
    return card, _token(checks, gps, warnings, asked)


async def share(repo: Repo, token: str) -> str:
    checks, gps, warnings, asked = _state(token)
    now = now_utc()
    card = build_incident_card(checks, gps, warnings, asked, now)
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

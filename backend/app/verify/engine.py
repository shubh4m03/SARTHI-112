"""Runs every Witness-mode check. Deterministic: no LLM calls in this layer."""

from datetime import UTC, datetime, timedelta

from app.domain.matching import match_chain
from app.domain.registry import derive_status
from app.schemas import (
    AlertChain,
    ChainState,
    ExtractionResult,
    GeoPoint,
    Hazard,
    ImageAnalysis,
    IncidentType,
    Status,
    VerificationCheck,
)
from app.verify.crossmodal import condition_checks, incident_type_check, people_check
from app.verify.injection import looks_injected
from app.verify.location import verify_location

RECENT = timedelta(minutes=30)
ALERT_HAZARDS = {IncidentType.FLOOD: Hazard.FLOOD, IncidentType.FIRE: Hazard.FIRE}


def provenance_warnings(
    img: ImageAnalysis | None, exif_time: datetime | None, captured_at: datetime | None
) -> list[str]:
    """Photo provenance warnings: screenshot/stock, and EXIF time vs capture time."""
    if img is None:
        return []
    out = []
    if img.looks_like_screenshot_or_stock:
        out.append("photo_screenshot_or_stock")
    if exif_time and captured_at:
        exif, cap = (t if t.tzinfo else t.replace(tzinfo=UTC) for t in (exif_time, captured_at))
        out.append("photo_recent" if abs(cap - exif) <= RECENT else "photo_may_be_old")
    return out


def official_alert_check(
    checks: dict[str, VerificationCheck],
    chains: list[AlertChain],
    place: str | None,
    gps: GeoPoint | None,
    now: datetime,
) -> VerificationCheck | None:
    """An official_alert check if an active alert chain matches the type and place or GPS.

    A grounded UNCONFIRMED or CORROBORATED incident_type check is upgraded to VERIFIED in place.
    """
    t = checks["incident_type"]
    value = t.evidence.get("value")
    hazard = ALERT_HAZARDS.get(IncidentType(str(value))) if value else None
    if hazard is None or (place is None and gps is None):
        return None
    match = match_chain(chains, hazard, place, gps, now)
    status = derive_status(match.chain, now) if match else None
    if not match or status is None or status.state not in (ChainState.ACTIVE, ChainState.UPDATED):
        return None
    label = " (demo sample)" if status.demo_sample else ""
    if t.status in (Status.UNCONFIRMED, Status.CORROBORATED) and t.evidence.get("grounded"):
        t.status = Status.VERIFIED
        t.sources = [*t.sources, "official_alert"]
        t.reason = "An official alert for this area agrees."
    return VerificationCheck(
        field="official_alert",
        claim=status.current.headline,
        status=Status.VERIFIED,
        sources=["official_alert"],
        reason=f"Active official alert: {status.current.headline}{label}.",
        evidence={
            "chain_id": match.chain.chain_id,
            "sender": status.current.sender,
            "demo_sample": status.demo_sample,
        },
    )


async def run_checks(  # noqa: PLR0917  # verification inputs passed straight from the router
    ex: ExtractionResult,
    text: str,
    img: ImageAnalysis | None,
    gps: GeoPoint | None,
    chains: list[AlertChain],
    now: datetime,
) -> tuple[list[VerificationCheck], list[str]]:
    """Run every Witness check; returns the checks and warning codes."""
    warnings: list[str] = []
    # Never corroborate with a screenshot or stock photo.
    usable = img is not None and not img.looks_like_screenshot_or_stock
    img_for_corroboration = img if usable else None
    loc, loc_warnings = await verify_location(ex.location_text, text, gps)
    warnings += loc_warnings
    checks = {
        "incident_type": incident_type_check(ex, text, img_for_corroboration),
        "location": loc,
        "people_involved": people_check(ex, text, img_for_corroboration),
    }
    vis = img_for_corroboration
    cond = condition_checks(
        "condition:",
        ex.conditions,
        [c.value for c in vis.visible_conditions] if vis else [],
        vis,
        text,
    )
    haz = condition_checks(
        "hazard:", ex.hazards, [c.value for c in vis.visible_hazards] if vis else [], vis, text
    )
    # A place that conflicts with GPS is not evidence of where the user is.
    place = loc.evidence.get("place") if loc.status is not Status.CONFLICT else None
    alert = official_alert_check(checks, chains, str(place) if place else None, gps, now)
    result = [*checks.values(), *cond, *haz, *([alert] if alert else [])]
    if (
        ex.suspicious_instructions_detected
        or (img is not None and img.instruction_like_text)
        or looks_injected(text, img.text_in_image if img else None)
    ):
        warnings.append("suspicious_text_ignored")
    return result, warnings

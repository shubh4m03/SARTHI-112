"""Rule-based community headline drafts. Never Gemini.

Built only from a stored Witness card's verification fields:
- VERIFIED / CORROBORATED / USER_CONFIRMED facts are stated plainly;
- a single-source fact in the reporter's own grounded words is labelled "reported";
- CONFLICT, MISSING, photo-only and ungrounded claims are left out.
Locality is the reporter's own grounded place name, else GPS rounded to 2 dp, else
"Location not shared". No transcript, photo, exact coordinates or identity is copied.
"""

from app.headlines.models import (
    LOCALITY_MAX,
    SUMMARY_MAX,
    TITLE_MAX,
    DraftCheck,
    HeadlinePriority,
)
from app.schemas import IncidentCard, IncidentType, Status, VerificationCheck

PLAIN = {Status.VERIFIED, Status.CORROBORATED, Status.USER_CONFIRMED}
NO_LOCATION = "Location not shared"
TYPE_LABEL = {
    IncidentType.ROAD_CRASH: "Road crash",
    IncidentType.FIRE: "Fire",
    IncidentType.FLOOD: "Flooding",
    IncidentType.BUILDING_COLLAPSE: "Building collapse",
    IncidentType.MEDICAL: "Medical emergency",
    IncidentType.ELECTRICAL: "Electrical hazard",
    IncidentType.VIOLENCE_THREAT: "Threat of violence",
    IncidentType.OTHER: "Incident",
}


def _reported(check: VerificationCheck) -> bool:
    """One source, but in the reporter's own grounded words (not photo-only)."""
    return (
        check.status is Status.UNCONFIRMED
        and "text" in check.sources
        and bool(check.evidence.get("grounded"))
    )


def usable(check: VerificationCheck) -> bool:
    """Return True if a check may appear in a draft: plainly confirmed or 'reported'."""
    return check.status in PLAIN or _reported(check)


def _incident(checks: dict[str, VerificationCheck]) -> tuple[str, IncidentType | None, bool]:
    """(label, type, plain). Unusable types become a generic 'Incident reported'."""
    t = checks.get("incident_type")
    value = t.evidence.get("value") if t else None
    if t is None or not usable(t) or value is None:
        return "Incident", None, False
    try:
        itype = IncidentType(str(value))
    except ValueError:
        return "Incident", None, False
    if itype is IncidentType.UNKNOWN:
        return "Incident", None, False
    return TYPE_LABEL.get(itype, "Incident"), itype, t.status in PLAIN


def locality(card: IncidentCard) -> str:
    """Return the grounded place name, else GPS rounded to 2 dp, else NO_LOCATION."""
    loc = next((c for c in card.fields if c.field == "location"), None)
    place = loc.evidence.get("place") if loc and loc.status is not Status.CONFLICT else None
    if place and loc is not None and loc.evidence.get("grounded"):
        return str(place).strip()[:LOCALITY_MAX] or NO_LOCATION
    if card.location is not None:
        return f"{card.location.lat:.2f},{card.location.lng:.2f}"
    return NO_LOCATION


def _people(check: VerificationCheck | None) -> str | None:
    if check is None or not usable(check) or not check.claim.isdigit():
        return None
    n = int(check.claim)
    noun = "person" if n == 1 else "people"
    suffix = "" if check.status in PLAIN else " (reported)"
    return f"{n} {noun} involved{suffix}"


def _condition(check: VerificationCheck) -> str | None:
    if not usable(check):
        return None
    code = str(check.evidence.get("value") or check.field.split(":", 1)[-1])
    label = code.lower().replace("_", " ")
    return label if check.status in PLAIN else f"{label} (reported)"


def build_draft(
    card: IncidentCard,
) -> tuple[str, str, str, str | None, HeadlinePriority, list[DraftCheck]]:
    """Return (title, summary, locality_text, incident_type, priority, draft_checks)."""
    checks = {c.field: c for c in card.fields}
    label, itype, plain = _incident(checks)
    place = locality(card)
    verb = "" if plain else " reported"
    where = f" near {place}" if place != NO_LOCATION else ""
    title = f"{label}{verb}{where}"[:TITLE_MAX]
    parts = [_people(checks.get("people_involved"))]
    parts += [_condition(c) for c in card.fields if c.field.startswith(("condition:", "hazard:"))]
    facts = [p for p in parts if p]
    summary = " · ".join(facts) if facts else "No other details confirmed."
    draft_checks = [DraftCheck(field=c.field, status=c.status.value) for c in card.fields]
    return (
        title,
        summary[:SUMMARY_MAX],
        place,
        itype.value if itype else None,
        HeadlinePriority(card.priority.value),
        draft_checks,
    )

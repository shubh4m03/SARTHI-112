"""Rules engine for Witness mode: priority, clarifying question, operator script, card.

Input is only the verified checks. Gemini output never reaches these functions directly.
- Plain facts: VERIFIED, CORROBORATED, USER_CONFIRMED.
- Single-source facts (UNCONFIRMED but grounded in the user's words): "Caller reports ...".
- CONFLICT, MISSING and ungrounded values are left out of the script.
"""

from datetime import datetime

from app.rules.firstaid import first_aid_for
from app.rules.labels import CONDITION, INCIDENT, LANGS, QUESTION, SCRIPT
from app.schemas import (
    ClarifyingQuestion,
    ConditionCode,
    GeoPoint,
    IncidentCard,
    IncidentType,
    Priority,
    Status,
    VerificationCheck,
)

PLAIN = {Status.VERIFIED, Status.CORROBORATED, Status.USER_CONFIRMED}
CRITICAL_CONDITIONS = {
    ConditionCode.NOT_BREATHING,
    ConditionCode.UNCONSCIOUS,
    ConditionCode.HEAVY_BLEEDING,
    ConditionCode.TRAPPED,
    ConditionCode.FIRE_SPREADING,
    ConditionCode.PERSON_IN_WATER,
}
INJURIES = CRITICAL_CONDITIONS | {
    ConditionCode.BLEEDING,
    ConditionCode.BURNS,
    ConditionCode.FRACTURE_SUSPECTED,
}
HIGH_TYPES = {
    IncidentType.FIRE,
    IncidentType.FLOOD,
    IncidentType.ELECTRICAL,
    IncidentType.ROAD_CRASH,
}


def grounded(c: VerificationCheck) -> bool:
    """True if the check is a plain fact or its value was found in the user's words."""
    return c.status in PLAIN or c.evidence.get("grounded") is True


def scriptable(c: VerificationCheck) -> bool:
    """True if the check may appear in the operator script (plain, or grounded UNCONFIRMED)."""
    return c.status in PLAIN or (
        c.status is Status.UNCONFIRMED and c.evidence.get("grounded") is True
    )


def by_field(checks: list[VerificationCheck]) -> dict[str, VerificationCheck]:
    """Index checks by field name (a later duplicate wins)."""
    return {c.field: c for c in checks}


def resolved_type(checks: list[VerificationCheck]) -> IncidentType:
    """The incident type value on the incident_type check, or UNKNOWN."""
    c = by_field(checks).get("incident_type")
    value = c.evidence.get("value") if c else None
    return IncidentType(str(value)) if value else IncidentType.UNKNOWN


def conditions(checks: list[VerificationCheck], prefix: str) -> list[VerificationCheck]:
    """Checks whose field starts with `prefix` (e.g. "condition:" or "hazard:")."""
    return [c for c in checks if c.field.startswith(prefix)]


def priority(checks: list[VerificationCheck]) -> Priority:
    """Uses only values that passed grounding (or that the user confirmed)."""
    codes = {
        ConditionCode(str(c.evidence["value"]))
        for c in conditions(checks, "condition:") + conditions(checks, "hazard:")
        if grounded(c)
    }
    t = by_field(checks).get("incident_type")
    itype = resolved_type(checks) if t and grounded(t) else IncidentType.UNKNOWN
    if codes & CRITICAL_CONDITIONS or itype is IncidentType.BUILDING_COLLAPSE:
        return Priority.CRITICAL
    if codes & INJURIES or itype in HIGH_TYPES:
        return Priority.HIGH
    return Priority.MEDIUM


def _sentence(key: str, lang: str, single_source: bool, **kw: object) -> str:
    text = SCRIPT[key][lang].format(**kw)
    return SCRIPT["caller_reports"][lang] + text if single_source else text


def operator_script(checks: list[VerificationCheck], location: GeoPoint | None) -> dict[str, str]:
    """The 112 operator script per language, built only from scriptable checks.

    Single-source facts are prefixed "Caller reports"; GPS coordinates are appended if shared.
    """
    f = by_field(checks)
    t = f.get("incident_type")
    loc = f.get("location")
    people = f.get("people_involved")
    out: dict[str, str] = {}
    for lang in LANGS:
        parts: list[str] = []
        type_ok = t is not None and scriptable(t)
        tlabel = INCIDENT[resolved_type(checks).value if type_ok else "UNKNOWN"][lang]
        place = loc.evidence.get("place") if loc and loc.status is not Status.CONFLICT else None
        single = bool(t and type_ok and t.status not in PLAIN)
        if place and loc is not None and loc.status in PLAIN:
            parts.append(_sentence("emergency_at", lang, single, type=tlabel, place=place))
        else:
            parts.append(_sentence("emergency", lang, single, type=tlabel))
            if place:  # a named place nobody checked: always the caller's words
                parts.append(_sentence("near", lang, True, place=place))
        if people and scriptable(people):
            parts.append(
                _sentence(
                    "people", lang, people.status not in PLAIN, n=people.evidence.get("value")
                )
            )
        for c in conditions(checks, "condition:"):
            if scriptable(c):
                label = CONDITION[str(c.evidence["value"])][lang]
                label = label[0].upper() + label[1:] if lang == "en" else label
                parts.append(_sentence("condition", lang, c.status not in PLAIN, c=label))
        hazards = [c for c in conditions(checks, "hazard:") if scriptable(c)]
        for single in (False, True):  # plain facts first, then "Caller reports"
            group = [
                CONDITION[str(c.evidence["value"])][lang]
                for c in hazards
                if (c.status not in PLAIN) is single
            ]
            if group:
                parts.append(_sentence("danger", lang, single, h=", ".join(group)))
        if location is not None:
            parts.append(
                SCRIPT["gps"][lang].format(lat=f"{location.lat:.4f}", lng=f"{location.lng:.4f}")
            )
        out[lang] = " ".join(parts)
    return out


def _q(template: str, field: str, qid: str | None = None, **kw: object) -> ClarifyingQuestion:
    """Keyword values may be per-language dicts ({"en": ..., "hi": ..., "pa": ...})."""

    def pick(v: object, lang: str) -> object:
        return v[lang] if isinstance(v, dict) else v

    text = {
        lang: QUESTION[template][lang].format(**{k: pick(v, lang) for k, v in kw.items()})
        for lang in LANGS
    }
    return ClarifyingQuestion(id=qid or template, field=field, text=text)


def clarifying_question(  # noqa: PLR0912  # one flat branch per verdict keeps the rule table auditable
    checks: list[VerificationCheck], asked: set[str]
) -> ClarifyingQuestion | None:
    """At most one question: location > incident type > people count > conditions.

    An unchecked place is asked about even when GPS is shared (the fix may be far from the
    place named), but then after the incident type: the operator already has coordinates.
    """
    f = by_field(checks)
    candidates: list[ClarifyingQuestion] = []
    loc = f.get("location")
    loc_after_type: ClarifyingQuestion | None = None
    if loc and loc.evidence.get("place"):
        if loc.status is Status.CONFLICT:
            km = round(float(str(loc.evidence.get("distance_m", 0))) / 1000, 1)
            candidates.append(
                _q("location_conflict", "location", place=loc.evidence["place"], km=km)
            )
        elif loc.status is Status.UNCONFIRMED and loc.evidence.get("grounded"):
            q = _q("location_unconfirmed", "location", place=loc.evidence["place"])
            if loc.evidence.get("gps"):
                loc_after_type = q
            else:
                candidates.append(q)
    t = f.get("incident_type")
    if t and t.evidence.get("value"):
        said = {lang: INCIDENT[str(t.evidence["value"])][lang] for lang in LANGS}
        if t.status is Status.CONFLICT:
            seen = INCIDENT[str(t.evidence.get("image_value", "UNKNOWN"))]
            candidates.append(_q("type_conflict", "incident_type", said=said, seen=seen))
        elif t.status is Status.UNCONFIRMED and t.evidence.get("grounded"):
            candidates.append(_q("type_unconfirmed", "incident_type", said=said))
    if loc_after_type is not None:
        candidates.append(loc_after_type)
    p = f.get("people_involved")
    if p and p.status is Status.UNCONFIRMED and p.evidence.get("grounded"):
        n, m = p.evidence.get("value"), p.evidence.get("image_min")
        if m is not None:
            candidates.append(_q("people_partial", "people_involved", n=n, m=m))
        else:
            candidates.append(_q("people_unconfirmed", "people_involved", n=n))
    for c in conditions(checks, "condition:"):
        if c.status is Status.UNCONFIRMED and c.evidence.get("grounded"):
            code = str(c.evidence["value"])
            candidates.append(
                _q("condition_unconfirmed", c.field, f"condition:{code}", c=CONDITION[code])
            )
    return next((q for q in candidates if q.id not in asked), None)


def build_incident_card(
    checks: list[VerificationCheck],
    location: GeoPoint | None,
    warnings: list[str],
    asked: set[str],
    now: datetime,
) -> IncidentCard:
    """Assemble the incident card from verified checks, GPS, warnings and asked questions."""
    itype = resolved_type(checks)
    return IncidentCard(
        incident_type=itype,
        priority=priority(checks),
        fields=checks,
        operator_script=operator_script(checks, location),
        first_aid=first_aid_for(itype),
        clarifying_question=clarifying_question(checks, asked),
        location=location,
        warnings=warnings,
        generated_at=now,
    )

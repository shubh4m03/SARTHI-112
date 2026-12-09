"""Cross-modal checks: the user's words vs an independent reading of the photo."""

from app.schemas import (
    ConditionClaim,
    ExtractionResult,
    ImageAnalysis,
    IncidentType,
    Status,
    VerificationCheck,
)
from app.verify.grounding import is_grounded

STRONG_CONFIDENCE = 0.8


def incident_type_check(
    ex: ExtractionResult, text: str, img: ImageAnalysis | None
) -> VerificationCheck:
    """Check the stated incident type against the user's words and the photo's reading."""
    said = ex.incident_type.value
    ok = said not in (None, IncidentType.UNKNOWN) and is_grounded(ex.incident_type.quote, text)
    seen = img.incident_type if img and img.incident_type is not IncidentType.UNKNOWN else None
    ev: dict[str, object] = {"quote": ex.incident_type.quote, "grounded": ok}
    if seen:
        ev["image_value"] = seen.value
    if not ok:
        return _incident_ungrounded(seen, ev)
    assert said is not None
    ev["value"] = said.value
    return _incident_stated(ex, said, seen, ev)


def _incident_ungrounded(seen: IncidentType | None, ev: dict[str, object]) -> VerificationCheck:
    """Incident type not grounded in the words: photo-only reading, or missing."""
    if seen:
        ev["value"] = seen.value
        return VerificationCheck(
            field="incident_type",
            claim=seen.value,
            status=Status.UNCONFIRMED,
            sources=["image"],
            reason="Seen in the photo only.",
            evidence=ev,
        )
    return VerificationCheck(
        field="incident_type",
        claim="",
        status=Status.MISSING,
        reason="What happened is not clear yet.",
        evidence=ev,
    )


def _incident_stated(
    ex: ExtractionResult, said: IncidentType, seen: IncidentType | None, ev: dict[str, object]
) -> VerificationCheck:
    """Incident type grounded in the words: compare with the photo's reading, if any."""
    if seen is said:
        return VerificationCheck(
            field="incident_type",
            claim=said.value,
            status=Status.CORROBORATED,
            sources=["text", "image"],
            reason="Your words and the photo agree.",
            evidence=ev,
        )
    if seen:
        return VerificationCheck(
            field="incident_type",
            claim=said.value,
            status=Status.CONFLICT,
            sources=["text", "image"],
            reason="Your words and the photo disagree.",
            evidence=ev,
        )
    strong = ex.incident_type.confidence >= STRONG_CONFIDENCE
    return VerificationCheck(
        field="incident_type",
        claim=said.value,
        status=Status.UNCONFIRMED,
        sources=["text"],
        reason="Clearly stated in your words (one source)." if strong else "From your words only.",
        evidence=ev,
    )


def people_check(ex: ExtractionResult, text: str, img: ImageAnalysis | None) -> VerificationCheck:
    """Check the stated people count against the minimum visible in the photo."""
    n = ex.people_involved.value
    ok = n is not None and is_grounded(ex.people_involved.quote, text)
    m = img.visible_people_min if img else None
    ev: dict[str, object] = {"quote": ex.people_involved.quote, "grounded": ok, "value": n}
    if not ok:
        return VerificationCheck(
            field="people_involved",
            claim="" if n is None else str(n),
            status=Status.MISSING if n is None else Status.UNCONFIRMED,
            reason="Not said." if n is None else "Not found in your words.",
            evidence=ev,
        )
    assert n is not None
    if m is None:
        return VerificationCheck(
            field="people_involved",
            claim=str(n),
            status=Status.UNCONFIRMED,
            sources=["text"],
            reason="From your words only.",
            evidence=ev,
        )
    ev["image_min"] = m
    if m >= n:
        return VerificationCheck(
            field="people_involved",
            claim=str(n),
            status=Status.CORROBORATED,
            sources=["text", "image"],
            reason=f"The photo shows at least {m}.",
            evidence=ev,
        )
    return VerificationCheck(
        field="people_involved",
        claim=str(n),
        status=Status.UNCONFIRMED,
        sources=["text", "image"],
        reason=f"You said {n}, the photo shows at least {m}.",
        evidence=ev,
    )


def condition_checks(
    prefix: str,
    claims: list[ConditionClaim],
    visible: list[str],
    img: ImageAnalysis | None,
    text: str,
) -> list[VerificationCheck]:
    """One check per claimed or visible condition code, with field `prefix` + code.

    Photo-only codes are UNCONFIRMED and ungrounded, so they never reach the script.
    """
    out: dict[str, VerificationCheck] = {}
    for c in claims:
        code = c.code.value
        if code in out:
            continue
        out[code] = _claimed_condition(prefix, c, visible, img, text)
    for code in visible:
        if code not in out:
            out[code] = _photo_only_condition(prefix, code, img)
    return list(out.values())


def _boxes(img: ImageAnalysis | None, code: str) -> list[int]:
    """Indexes of the photo detections that support `code`."""
    return [i for i, d in enumerate(img.detections if img else []) if d.supports.upper() == code]


def _claimed_condition(
    prefix: str,
    c: ConditionClaim,
    visible: list[str],
    img: ImageAnalysis | None,
    text: str,
) -> VerificationCheck:
    """The check for one condition the caller claimed."""
    code = c.code.value
    ok = is_grounded(c.quote, text)
    boxes = _boxes(img, code)
    ev: dict[str, object] = {"value": code, "quote": c.quote, "grounded": ok, "boxes": boxes}
    if not ok:
        return VerificationCheck(
            field=f"{prefix}{code}",
            claim=c.description or code,
            status=Status.UNCONFIRMED,
            reason="Not found in your words, so it is ignored.",
            evidence=ev,
        )
    if code in visible:
        return VerificationCheck(
            field=f"{prefix}{code}",
            claim=c.description or code,
            status=Status.CORROBORATED,
            sources=["text", "image"],
            reason="Your words and the photo agree.",
            evidence=ev,
        )
    return VerificationCheck(
        field=f"{prefix}{code}",
        claim=c.description or code,
        status=Status.UNCONFIRMED,
        sources=["text"],
        reason="Caller reports (one source).",
        evidence=ev,
    )


def _photo_only_condition(prefix: str, code: str, img: ImageAnalysis | None) -> VerificationCheck:
    """The check for a condition seen in the photo only (never added to the script)."""
    return VerificationCheck(
        field=f"{prefix}{code}",
        claim=code,
        status=Status.UNCONFIRMED,
        sources=["image"],
        reason="Seen in the photo only. Not added to the script.",
        evidence={"value": code, "grounded": False, "image_only": True, "boxes": _boxes(img, code)},
    )

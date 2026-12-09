"""Location check, GPS-only by design (no map lookups, no paid APIs).

A usable GPS fix on its own is the verified location. A place the caller names is their words
and is never checked against a map, so it stays UNCONFIRMED even when GPS is shared (the GPS can
be far away, e.g. reporting for a relative): the 112 script then says "Caller reports" and the
user is asked to confirm it. A rough fix (accuracy worse than WEAK_GPS_M) is never VERIFIED.
"""

from app.schemas import GeoPoint, GroundedStr, Source, Status, VerificationCheck
from app.verify.grounding import is_grounded

WEAK_GPS_M = 1000


async def verify_location(
    spoken: GroundedStr, text: str, gps: GeoPoint | None
) -> tuple[VerificationCheck, list[str]]:
    """The location check from the named place (if grounded) and GPS, plus warnings."""
    warnings: list[str] = []
    place = spoken.value if spoken.value and is_grounded(spoken.quote, text) else None
    if gps is not None and gps.accuracy_m is not None and gps.accuracy_m > WEAK_GPS_M:
        warnings.append("gps_weak")
    status, reason, sources = _location_outcome(place, gps, "gps_weak" in warnings)
    return _location_check(place, gps, status, reason, sources), warnings


def _location_outcome(
    place: str | None, gps: GeoPoint | None, weak: bool
) -> tuple[Status, str, list[Source]]:
    """Status, reason and sources for the location check."""
    if place is None and gps is None:
        return Status.MISSING, "No location yet. Share your location or name a landmark.", []
    if place is None:
        assert gps is not None
        if weak:
            return (
                Status.UNCONFIRMED,
                "Your phone's GPS fix is rough. Name a landmark if you can.",
                ["gps"],
            )
        return Status.VERIFIED, "Location from your phone's GPS.", ["gps"]
    if gps is None:
        return Status.UNCONFIRMED, "Share your location to confirm this place.", ["text"]
    # Both a named place and GPS: the place is still only the caller's words. Distance to
    # the fix is not checked (no map lookups), so it is never presented as verified.
    return (
        Status.UNCONFIRMED,
        "Your phone's GPS is sent separately. The place you named was not checked on a map.",
        ["text"],
    )


def _location_check(
    place: str | None, gps: GeoPoint | None, status: Status, reason: str, sources: list[Source]
) -> VerificationCheck:
    """Build the location check; the claim is the named place, else the coarse GPS fix."""
    gps_ev = gps.model_dump() if gps else None
    claim = place or (f"{gps.lat:.4f}, {gps.lng:.4f}" if gps else "")
    evidence = {"place": place, "gps": gps_ev, "grounded": place is not None}
    return VerificationCheck(
        field="location",
        claim=claim,
        status=status,
        sources=sources,
        reason=reason,
        evidence=evidence,
    )

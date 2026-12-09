"""Location check, GPS-only by design (no map lookups, no paid APIs).

The phone's GPS fix is the verified location. A place the caller names is kept as their words
and is never checked against a map, so it alone stays UNCONFIRMED.
"""

from app.schemas import GeoPoint, GroundedStr, Source, Status, VerificationCheck
from app.verify.grounding import is_grounded

WEAK_GPS_M = 1000


async def verify_location(
    spoken: GroundedStr, text: str, gps: GeoPoint | None
) -> tuple[VerificationCheck, list[str]]:
    warnings: list[str] = []
    place = spoken.value if spoken.value and is_grounded(spoken.quote, text) else None
    gps_ev = gps.model_dump() if gps else None
    if gps is not None and gps.accuracy_m is not None and gps.accuracy_m > WEAK_GPS_M:
        warnings.append("gps_weak")

    def check(
        status: Status, reason: str, sources: list[Source], **ev: object
    ) -> VerificationCheck:
        claim = place or (f"{gps.lat:.4f}, {gps.lng:.4f}" if gps else "")
        evidence = {"place": place, "gps": gps_ev, "grounded": place is not None, **ev}
        return VerificationCheck(
            field="location",
            claim=claim,
            status=status,
            sources=sources,
            reason=reason,
            evidence=evidence,
        )

    if place is None and gps is None:
        return check(
            Status.MISSING, "No location yet. Share your location or name a landmark.", []
        ), warnings
    if place is None:
        assert gps is not None
        return check(Status.VERIFIED, "Location from your phone's GPS.", ["gps"]), warnings
    if gps is None:
        return (
            check(Status.UNCONFIRMED, "Share your location to confirm this place.", ["text"]),
            warnings,
        )
    # Both a named place and GPS: the phone's fix is the verified location; the spoken
    # place is kept as the caller's words.
    return (
        check(
            Status.VERIFIED,
            "Location from your phone's GPS. The place you named was not checked on a map.",
            ["gps"],
        ),
        warnings,
    )

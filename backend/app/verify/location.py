"""Location check: spoken place vs phone GPS, through Google Geocoding and haversine distance."""

from app.domain.geo import haversine_m
from app.schemas import GeoPoint, GroundedStr, Source, Status, VerificationCheck
from app.services.maps import geocode, maps_enabled
from app.verify.grounding import is_grounded

VERIFIED_M = 500
APPROX_M = 2000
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
    if not maps_enabled():
        # GPS-only mode (no Maps key): the phone's fix is the verified location; the spoken
        # place is kept as the caller's words.
        return (
            check(
                Status.VERIFIED,
                "Location from your phone's GPS. The place you named was not checked on a map.",
                ["gps"],
            ),
            warnings,
        )
    point = await geocode(place, gps)
    if point is None:
        return (
            check(
                Status.UNCONFIRMED, "Could not find this place on the map. Using your GPS.", ["gps"]
            ),
            warnings,
        )
    dist = haversine_m(gps.lat, gps.lng, point.lat, point.lng)
    ev = {"geocoded": point.model_dump(), "distance_m": round(dist)}
    if dist <= VERIFIED_M:
        return check(
            Status.VERIFIED,
            "The place you named matches your GPS.",
            ["text", "gps", "geocoding"],
            **ev,
        ), warnings
    if dist <= APPROX_M:
        return check(
            Status.CORROBORATED,
            f"The place you named is about {dist / 1000:.1f} km from your GPS.",
            ["text", "gps", "geocoding"],
            **ev,
        ), warnings
    return (
        check(
            Status.CONFLICT,
            f"You said “{place}”, but your phone is {dist / 1000:.1f} km away.",
            ["text", "gps", "geocoding"],
            **ev,
        ),
        warnings,
    )

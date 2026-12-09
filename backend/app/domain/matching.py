"""Registry matching: find the official alert chain a forwarded message is talking about.

Deterministic. A chain matches only when the hazard is compatible AND the place agrees (spoken
place matches the alert's area keywords, or the user's GPS is inside the alert circle).
"""

from dataclasses import dataclass, field

from rapidfuzz import fuzz

from app.domain.geo import haversine_m
from app.schemas import AlertChain, GeoPoint, Hazard
from app.verify.grounding import normalize

PLACE_THRESHOLD = 85

# Hazards that official alerts and rumours use interchangeably.
FAMILIES: list[set[Hazard]] = [
    {Hazard.FLOOD, Hazard.HEAVY_RAIN, Hazard.DAM_RELEASE, Hazard.CYCLONE},
    {Hazard.FIRE, Hazard.CHEMICAL},
    {Hazard.EARTHQUAKE, Hazard.LANDSLIDE},
]


def hazard_score(claimed: Hazard | None, official: Hazard) -> int:
    if claimed is None or claimed in (Hazard.UNKNOWN, Hazard.OTHER):
        return 0
    if claimed is official:
        return 3
    if any(claimed in f and official in f for f in FAMILIES):
        return 2
    return -1


def place_matches(place: str, keywords: list[str]) -> str | None:
    """Return the keyword that the spoken place matches, if any."""
    p = normalize(place)
    if not p:
        return None
    for kw in keywords:
        k = normalize(kw)
        if not k:
            continue
        if k in p or (len(p) >= 4 and p in k):
            return kw
        if len(k) >= 4 and fuzz.partial_ratio(k, p) >= PLACE_THRESHOLD:
            return kw
    return None


@dataclass
class Match:
    chain: AlertChain
    score: int
    reasons: list[str] = field(default_factory=list)


def match_chain(
    chains: list[AlertChain],
    hazard: Hazard | None,
    place: str | None,
    gps: GeoPoint | None,
) -> Match | None:
    best: Match | None = None
    for chain in chains:
        # Match on every place name and hazard the chain has used, so an UPDATE that renames
        # the area still catches forwards of the original message.
        keywords = sorted({kw for m in chain.messages for kw in m.area_keywords})
        first = chain.messages[0]
        h = max(hazard_score(hazard, m.hazard) for m in chain.messages)
        if h < 0:
            continue
        reasons: list[str] = []
        score = h
        if h > 0:
            reasons.append("hazard_match" if h == 3 else "hazard_related")
        place_ok = False
        if place:
            kw = place_matches(place, keywords)
            if kw:
                place_ok = True
                score += 3
                reasons.append(f"place_match:{kw}")
        if gps is not None:
            dist_km = haversine_m(gps.lat, gps.lng, first.lat, first.lng) / 1000
            if dist_km <= first.radius_km:
                place_ok = True
                score += 2
                reasons.append(f"gps_inside:{dist_km:.1f}")
        if not place_ok:
            continue
        latest_sent = max(m.sent for m in chain.messages)
        if (
            best is None
            or score > best.score
            or (score == best.score and latest_sent > max(m.sent for m in best.chain.messages))
        ):
            best = Match(chain=chain, score=score, reasons=reasons)
    return best

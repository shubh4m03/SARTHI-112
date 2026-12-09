"""Registry matching: find the official alert chain a forwarded message is talking about.

Deterministic. A chain matches only when the hazard is compatible AND the place agrees:
- if the message names a place, that place must match the alert's area keywords as whole
  words (a named place that does not match rules the chain out, even if GPS is inside);
- if the message names no place, the user's GPS must be inside the alert circle.
Among matches, a live alert (active, updated, upcoming) always beats a cancelled or expired one,
so an old cancellation can never hide a current warning.
"""

from dataclasses import dataclass, field
from datetime import datetime

from rapidfuzz import fuzz

from app.domain.geo import haversine_m
from app.domain.registry import derive_status
from app.schemas import AlertChain, ChainState, GeoPoint, Hazard
from app.verify.grounding import normalize

FUZZY_TOKEN = 85  # per-word spelling variants: "Ludhiyana" ~ "Ludhiana"
MIN_FUZZY_LEN = 5

# Hazards that official alerts and rumours use interchangeably.
FAMILIES: list[set[Hazard]] = [
    {Hazard.FLOOD, Hazard.HEAVY_RAIN, Hazard.DAM_RELEASE, Hazard.CYCLONE},
    {Hazard.FIRE, Hazard.CHEMICAL},
    {Hazard.EARTHQUAKE, Hazard.LANDSLIDE},
]
LIVE = {ChainState.ACTIVE, ChainState.UPDATED, ChainState.UPCOMING}


def hazard_score(claimed: Hazard | None, official: Hazard) -> int:
    """Score hazard agreement: 3 exact, 2 same family, 0 unknown, -1 incompatible."""
    if claimed is None or claimed in (Hazard.UNKNOWN, Hazard.OTHER):
        return 0
    if claimed is official:
        return 3
    if any(claimed in f and official in f for f in FAMILIES):
        return 2
    return -1


def _tokens_match(kw: list[str], window: list[str]) -> bool:
    for k, w in zip(kw, window, strict=True):
        if k == w:
            continue
        if len(k) < MIN_FUZZY_LEN or len(w) < MIN_FUZZY_LEN or fuzz.ratio(k, w) < FUZZY_TOKEN:
            return False
    return True


def place_matches(place: str, keywords: list[str]) -> str | None:
    """Return the keyword whose words appear, in order and as whole words, in the place."""
    words = normalize(place).split()
    if not words:
        return None
    for kw in keywords:
        kw_words = normalize(kw).split()
        n = len(kw_words)
        if not n or n > len(words):
            continue
        if any(_tokens_match(kw_words, words[i : i + n]) for i in range(len(words) - n + 1)):
            return kw
    return None


@dataclass
class Match:
    """A candidate chain with its match score, liveness and reason codes."""

    chain: AlertChain
    score: int
    live: bool
    reasons: list[str] = field(default_factory=list)


def match_chain(
    chains: list[AlertChain],
    hazard: Hazard | None,
    place: str | None,
    gps: GeoPoint | None,
    now: datetime,
) -> Match | None:
    """Return the best-matching alert chain for a forwarded message, or None.

    Args:
        chains: Alert chains to consider.
        hazard: Hazard the message claims, if any.
        place: Place the message names, if any.
        gps: User's location, if shared.
        now: Clock used to derive each chain's state.

    Returns:
        The match ranked highest by (live, score, latest message sent), or None.
    """
    best: Match | None = None
    best_key: tuple[bool, int, datetime] | None = None
    for chain in chains:
        status = derive_status(chain, now)
        if status is None:
            continue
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
        if place:
            kw = place_matches(place, keywords)
            if kw is None:
                continue  # the message names somewhere else
            score += 3
            reasons.append(f"place_match:{kw}")
        if gps is not None:
            dist_km = haversine_m(gps.lat, gps.lng, first.lat, first.lng) / 1000
            if dist_km <= first.radius_km:
                score += 2
                reasons.append(f"gps_inside:{dist_km:.1f}")
            elif not place:
                continue
        elif not place:
            continue
        live = status.state in LIVE
        key = (live, score, max(m.sent for m in chain.messages))
        if best_key is None or key > best_key:
            best, best_key = Match(chain=chain, score=score, live=live, reasons=reasons), key
    return best

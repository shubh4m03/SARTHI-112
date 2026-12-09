"""Check mode: forwarded message -> grounded claims -> registry match -> stored card.

Gemini only reads the message. Grounding drops anything not in the message's own words.
Matching and the decision are deterministic. Status is derived again on every card read.
"""

from dataclasses import dataclass
from datetime import timedelta

from rapidfuzz import fuzz

from app.config import get_settings
from app.domain.cards import CONTRADICTS_REASON, build_view, new_card_id
from app.domain.matching import Match, match_chain
from app.gemini.client import LLM
from app.gemini.samples import Sample, busy_fallback, check_fixture, check_recorded
from app.gemini.tasks import extract_claims
from app.repo import Repo, now_utc
from app.schemas import (
    CardView,
    CheckSnapshot,
    ClaimDirection,
    ClaimExtraction,
    GeoPoint,
    Hazard,
    Status,
    StoredCard,
    VerificationCheck,
)
from app.verify.grounding import is_grounded, normalize
from app.verify.injection import looks_injected

FIELDS = ("hazard", "place", "claimed_source", "claimed_instruction", "claimed_time")


@dataclass
class Grounded:
    """Claim values that survived grounding, used for registry matching."""

    hazard: Hazard | None
    place: str | None
    source: str | None
    relaxing: str | None = None  # grounded quote when the forward says "lifted / all clear"


def ground_claims(ex: ClaimExtraction, text: str) -> tuple[dict[str, VerificationCheck], Grounded]:
    """Build one check per claim field, keeping only values quoted from `text` itself.

    Args:
        ex: Gemini's extraction of the forwarded message.
        text: The forwarded message the quotes must come from.

    Returns:
        The per-field checks (MISSING or UNCONFIRMED) and the grounded values.
    """
    checks: dict[str, VerificationCheck] = {}
    kept: dict[str, str | None] = {}
    for name in FIELDS:
        gv = getattr(ex, name)
        value = gv.value.value if isinstance(gv.value, Hazard) else gv.value
        if value is None or value in (Hazard.UNKNOWN.value,):
            checks[name] = VerificationCheck(
                field=name, claim="", status=Status.MISSING, reason="The message does not say."
            )
            kept[name] = None
        elif not is_grounded(gv.quote, text):
            checks[name] = VerificationCheck(
                field=name,
                claim=str(value),
                status=Status.UNCONFIRMED,
                reason="Not found in the message's own words, so it is ignored.",
                # The model's ungrounded "quote" is not the user's text: it is never stored.
                evidence={"quote": None, "grounded": False},
            )
            kept[name] = None
        else:
            checks[name] = VerificationCheck(
                field=name,
                claim=str(value),
                status=Status.UNCONFIRMED,
                sources=["text"],
                reason="Stated in the message only.",
                evidence={"quote": gv.quote, "grounded": True},
            )
            kept[name] = str(value)
    hazard = Hazard(kept["hazard"]) if kept["hazard"] else None
    d = ex.direction
    relaxing = (
        d.quote if d.value is ClaimDirection.RELAXING and is_grounded(d.quote, text) else None
    )
    return checks, Grounded(
        hazard=hazard, place=kept["place"], source=kept["claimed_source"], relaxing=relaxing
    )


def apply_match(
    checks: dict[str, VerificationCheck], g: Grounded, match: Match | None, gps: GeoPoint | None
) -> None:
    """Update `checks` in place from the registry match (or its absence).

    Args:
        checks: Per-field checks from `ground_claims`; may gain `your_location` and `direction`.
        g: The grounded claim values.
        match: The matched official alert chain, or None.
        gps: The user's location, if shared.
    """
    if match is None:
        for c in checks.values():
            if c.status is Status.UNCONFIRMED and c.evidence.get("grounded"):
                c.reason = "No matching official alert was found."
        return
    _match_hazard(checks, g, match)
    _match_place(checks, g, match)
    _match_gps(checks, match, gps)
    _match_source(checks, g, match)
    _match_direction(checks, g, match)
    if checks["claimed_instruction"].status is Status.UNCONFIRMED:
        checks[
            "claimed_instruction"
        ].reason = (
            "Instructions in forwards are not checked. Follow the official instruction below."
        )


def _match_hazard(checks: dict[str, VerificationCheck], g: Grounded, match: Match) -> None:
    """Verify (or relate) the hazard against the official alert's event."""
    official = match.chain.messages[0]
    if "hazard_match" in match.reasons and g.hazard:
        checks["hazard"].status = Status.VERIFIED
        checks["hazard"].sources = ["text", "registry"]
        checks["hazard"].reason = f"Matches the official alert: {official.event}."
    elif "hazard_related" in match.reasons and g.hazard:
        # Related, not the same hazard: never shown as verified.
        checks["hazard"].reason = f"Related to an official alert about: {official.event}."


def _match_place(checks: dict[str, VerificationCheck], g: Grounded, match: Match) -> None:
    """Verify the named place when it matched a keyword of the official alert area."""
    official = match.chain.messages[0]
    place_kw = next(
        (r.split(":", 1)[1] for r in match.reasons if r.startswith("place_match:")), None
    )
    if place_kw and g.place:
        checks["place"].status = Status.VERIFIED
        checks["place"].sources = ["text", "registry"]
        checks["place"].reason = f"Inside the official alert area: {official.area_desc}."
        checks["place"].evidence["matched_keyword"] = place_kw


def _match_gps(checks: dict[str, VerificationCheck], match: Match, gps: GeoPoint | None) -> None:
    """Add a verified `your_location` check when the phone is inside the alert area."""
    gps_km = next((r.split(":", 1)[1] for r in match.reasons if r.startswith("gps_inside:")), None)
    if gps_km and gps is not None:
        checks["your_location"] = VerificationCheck(
            field="your_location",
            # Coarse (3 decimals, about 100 m): every check stores a card for 24 h.
            claim=f"{gps.lat:.3f}, {gps.lng:.3f}",
            status=Status.VERIFIED,
            sources=["gps", "registry"],
            reason=f"Your phone is inside the official alert area ({gps_km} km from its centre).",
            evidence={"distance_km": float(gps_km)},
        )


def _match_source(checks: dict[str, VerificationCheck], g: Grounded, match: Match) -> None:
    """Verify the claimed source against the official alert chain's senders."""
    if not g.source:
        return
    official = match.chain.messages[0]
    senders = {normalize(m.sender) for m in match.chain.messages}
    if any(fuzz.partial_ratio(normalize(g.source), s) >= 80 for s in senders):
        checks["claimed_source"].status = Status.VERIFIED
        checks["claimed_source"].sources = ["text", "registry"]
        checks["claimed_source"].reason = "The official alert came from this source."
    else:
        checks["claimed_source"].reason = f"The official alert came from {official.sender}."


def _match_direction(checks: dict[str, VerificationCheck], g: Grounded, match: Match) -> None:
    """Flag a relaxing forward that contradicts a live official alert."""
    if g.relaxing and match.live:
        # The official alert is real and in force; the forward says it is over. Never verified.
        checks["direction"] = VerificationCheck(
            field="direction",
            claim=g.relaxing,
            status=Status.UNCONFIRMED,
            sources=["text", "registry"],
            reason=CONTRADICTS_REASON,
            evidence={"quote": g.relaxing, "grounded": True, "direction": "RELAXING"},
        )


async def run_check(
    llm: LLM, repo: Repo, text: str, gps: GeoPoint | None, sample: Sample | None = None
) -> tuple[CardView, ClaimExtraction]:
    """Run Check mode end to end: extract, ground, match, store the card.

    Args:
        llm: Gemini client used to extract claims.
        repo: Storage for alert chains and cards.
        text: The forwarded message (replaced by the sample's text when `sample` is given).
        gps: The user's location, if shared.
        sample: A demo sample to run instead of user text.

    Returns:
        The public card view and the claim extraction.
    """
    # A demo sample: the server's own canonical text; its recorded fixture when preferred.
    if sample is not None:
        text = sample.text
    outcome = (await check_fixture(sample, repo) if sample else None) or await extract_claims(
        llm, text
    )
    outcome = busy_fallback(outcome, sample, check_recorded)
    fail_closed = outcome.value is None
    ex = outcome.value or ClaimExtraction()
    checks, grounded = ground_claims(ex, text)
    warnings: list[str] = []
    if ex.forward_pressure:
        warnings.append("forward_pressure")
    if ex.suspicious_instructions_detected or looks_injected(text):
        warnings.append("suspicious_text_ignored")

    now = now_utc()
    match = None
    if not fail_closed:
        chains = await repo.list_chains()
        match = match_chain(chains, grounded.hazard, grounded.place, gps, now)
    apply_match(checks, grounded, match, gps)

    card_id, id_hash = new_card_id()
    stored = StoredCard(
        id_hash=id_hash,
        kind="check",
        created_at=now,
        expire_at=now + timedelta(hours=get_settings().card_ttl_hours),
        check=CheckSnapshot(
            claim_fields=list(checks.values()),
            chain_id=match.chain.chain_id if match else None,
            match_reasons=match.reasons if match else [],
            warnings=warnings,
            fail_closed=fail_closed,
            ai=outcome.ai,
        ),
    )
    await repo.put_card(stored)
    return build_view(card_id, stored, match.chain if match else None, now), ex

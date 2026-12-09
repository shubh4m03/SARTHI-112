"""Self-running revocation demo: one isolated session per visitor, written up front.

POST /api/demo/start stores a private alert chain ("demo-<random>") whose messages carry
future `effective_at` times, plus two cards that point at it. Nothing runs in the background:
every read derives the state from the clock, so the card changes by itself:

    t+0 s   ALERT    move to Relief Centre A              -> action card VERIFIED (active)
    t+12 s  UPDATE   Centre A flooded, move to Centre B   -> action card SUPERSEDED
    t+24 s  forward  "all clear" (unverified, relaxing)   -> forward card CONFLICT

The cards are built from fixed structured extractions through the normal grounding, matching
and risk rules. The demo never calls Gemini. Everything is labelled SIMULATED and expires
(cards and chain) after DEMO_TTL, removed by the regular purge.
"""

import base64
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta
from typing import Literal

from pydantic import BaseModel

from app.config import get_settings
from app.domain.cards import hash_card_id
from app.domain.matching import match_chain
from app.domain.simulated import simulated
from app.repo import Repo
from app.repo.base import DEMO_CHAIN_PREFIX, is_demo_chain
from app.schemas import (
    AlertChain,
    CapMessage,
    CheckSnapshot,
    ClaimDirection,
    ClaimExtraction,
    GroundedDirection,
    GroundedHazard,
    GroundedStr,
    Hazard,
    MsgType,
    Severity,
    StoredCard,
)
from app.services.check import apply_match, ground_claims

DEMO_TTL = timedelta(minutes=15)
UPDATE_AT_S = 12
FORWARD_AT_S = 24
END_AT_S = 30
SENDER = "Demo DDMA (simulated)"
ALERT_HEADLINE = "SIMULATED: Zone A residents move to Relief Centre A"
UPDATE_HEADLINE = "SIMULATED: Relief Centre A flooded, move to Relief Centre B"
ACTION_TEXT = "SIMULATED flood alert from Demo DDMA: Zone A residents move to Relief Centre A"
FORWARD_TEXT = "SIMULATED forward: all clear, return home to Zone A"
TIMELINE: tuple[tuple[int, str], ...] = (
    (0, "ALERT: official order, Zone A moves to Relief Centre A"),
    (UPDATE_AT_S, "UPDATE: the authority replaces it, Centre A flooded, go to Centre B"),
    (FORWARD_AT_S, 'An unverified "all clear" forward tries to relax it, and is blocked'),
)


class TimelineStep(BaseModel):
    """One step of the demo timeline and whether it is done, current or upcoming."""

    at_s: int
    label: str
    state: Literal["done", "current", "upcoming"]


class DemoView(BaseModel):
    """Public state of one demo session: timeline and the card ids revealed so far."""

    session_id: str
    started_at: datetime
    now: datetime
    timeline: list[TimelineStep]
    action_card_id: str
    forward_card_id: str | None


def _card_id(session_id: str, role: str) -> str:
    """Card share ids derive from the session id with the server key.

    Nothing extra is stored, and the forward card's id cannot be guessed before the session
    reveals it at t+24 s.
    """
    key = get_settings().card_hmac_key.get_secret_value().encode()
    digest = hmac.new(key, f"{session_id}:{role}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest[:16]).decode().rstrip("=")


def _message(  # noqa: PLR0917  # fixed demo message fields, private helper
    ident: str, started: datetime, at_s: int, msg_type: MsgType, headline: str, instruction: str
) -> CapMessage:
    at = started + timedelta(seconds=at_s)
    return CapMessage(
        identifier=ident,
        sender=SENDER,
        sent=started,  # written up front; joins the chain at effective_at
        effective_at=at,
        msg_type=msg_type,
        references=None if msg_type is MsgType.ALERT else f"{ident.rsplit('-', 1)[0]}-alert",
        hazard=Hazard.FLOOD,
        event="Flood (simulated)",
        severity=Severity.SEVERE,
        headline=simulated(headline),
        description="SIMULATED demo message. Not a real alert.",
        instruction=simulated(instruction),
        area_desc="Zone A (simulated)",
        area_keywords=["Zone A"],
        lat=28.6139,
        lng=77.209,
        radius_km=1,
        effective=at,
        expires=started + DEMO_TTL,
    )


def demo_chain(session_id: str, started: datetime) -> AlertChain:
    """Build the session's simulated flood chain: the Alert and its timed Update."""
    return AlertChain(
        chain_id=session_id,
        demo_sample=True,
        messages=[
            _message(
                f"{session_id}-alert",
                started,
                0,
                MsgType.ALERT,
                ALERT_HEADLINE,
                "Move to Relief Centre A.",
            ),
            _message(
                f"{session_id}-update",
                started,
                UPDATE_AT_S,
                MsgType.UPDATE,
                UPDATE_HEADLINE,
                "Relief Centre A is flooded. Move to Relief Centre B.",
            ),
        ],
    )


ACTION_EXTRACTION = ClaimExtraction(
    hazard=GroundedHazard(value=Hazard.FLOOD, quote="flood", confidence=1),
    place=GroundedStr(value="Zone A", quote="Zone A", confidence=1),
    claimed_source=GroundedStr(value="Demo DDMA", quote="Demo DDMA", confidence=1),
    claimed_instruction=GroundedStr(
        value="move to Relief Centre A", quote="move to Relief Centre A", confidence=1
    ),
    language="en",
)
FORWARD_EXTRACTION = ClaimExtraction(
    place=GroundedStr(value="Zone A", quote="Zone A", confidence=1),
    claimed_instruction=GroundedStr(
        value="return home to Zone A", quote="return home to Zone A", confidence=1
    ),
    direction=GroundedDirection(value=ClaimDirection.RELAXING, quote="all clear", confidence=1),
    language="en",
)


def _card(  # noqa: PLR0917  # fixed demo card fields, private helper
    card_id: str, chain: AlertChain, ex: ClaimExtraction, text: str, at: datetime, end: datetime
) -> StoredCard:
    """The same grounding and matching code as Check mode, from a fixed extraction."""
    checks, grounded = ground_claims(ex, text)
    match = match_chain([chain], grounded.hazard, grounded.place, None, at)
    apply_match(checks, grounded, match, None)
    return StoredCard(
        id_hash=hash_card_id(card_id),
        kind="check",
        created_at=at,
        expire_at=end,
        check=CheckSnapshot(
            claim_fields=list(checks.values()),
            chain_id=chain.chain_id,
            match_reasons=match.reasons if match else [],
        ),
    )


async def start_demo(repo: Repo, now: datetime) -> str:
    """Store a new demo chain and its action and forward cards; return the session id."""
    session_id = DEMO_CHAIN_PREFIX + secrets.token_urlsafe(9)
    chain = demo_chain(session_id, now)
    end = now + DEMO_TTL
    await repo.put_chain(chain)
    action = _card(_card_id(session_id, "action"), chain, ACTION_EXTRACTION, ACTION_TEXT, now, end)
    forward_at = now + timedelta(seconds=FORWARD_AT_S)
    forward = _card(
        _card_id(session_id, "forward"), chain, FORWARD_EXTRACTION, FORWARD_TEXT, forward_at, end
    )
    await repo.put_card(action)
    await repo.put_card(forward)
    return session_id


def _timeline(elapsed_s: float) -> list[TimelineStep]:
    current = max((i for i, (at, _) in enumerate(TIMELINE) if at <= elapsed_s), default=-1)
    finished = elapsed_s >= END_AT_S
    steps = []
    for i, (at, label) in enumerate(TIMELINE):
        if i < current or (finished and i == current):
            state: Literal["done", "current", "upcoming"] = "done"
        elif i == current:
            state = "current"
        else:
            state = "upcoming"
        steps.append(TimelineStep(at_s=at, label=label, state=state))
    return steps


async def demo_view(repo: Repo, session_id: str, now: datetime) -> DemoView | None:
    """Return the session's view at `now`, or None if it is unknown or has expired."""
    if not is_demo_chain(session_id):
        return None
    chain = await repo.get_chain(session_id)
    if chain is None:
        return None
    started = chain.messages[0].sent
    if now >= started + DEMO_TTL:
        return None
    elapsed = (now - started).total_seconds()
    return DemoView(
        session_id=session_id,
        started_at=started,
        now=now,
        timeline=_timeline(elapsed),
        action_card_id=_card_id(session_id, "action"),
        forward_card_id=_card_id(session_id, "forward") if elapsed >= FORWARD_AT_S else None,
    )

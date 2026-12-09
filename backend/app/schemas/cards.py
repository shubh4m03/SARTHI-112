"""Stored and public card contracts."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.claims import AiMeta
from app.schemas.enums import Hazard
from app.schemas.incident import (
    ChainState,
    IncidentCard,
    MsgType,
    RiskDecision,
    Severity,
    Verdict,
    VerificationCheck,
)

# ---------------------------------------------------------------- stored + public cards


class CheckSnapshot(BaseModel):
    """What a Check-mode card stores. Status is NOT stored: it is derived on every read."""

    claim_fields: list[VerificationCheck]
    chain_id: str | None
    match_reasons: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    fail_closed: bool = False
    ai: AiMeta | None = None


class StoredCard(BaseModel):
    """A card as persisted: a Check snapshot or a Witness incident card, with expiry."""

    id_hash: str
    kind: Literal["check", "witness"]
    created_at: datetime
    expire_at: datetime
    check: CheckSnapshot | None = None
    witness: IncidentCard | None = None
    closed_at: datetime | None = None  # set when the reporter closes the card


class HistoryEntry(BaseModel):
    """One message in an alert chain's public history."""

    identifier: str
    msg_type: MsgType
    sent: datetime
    headline: str
    severity: Severity
    valid: bool


class OfficialView(BaseModel):
    """Public view of the matched official alert chain, with its history."""

    chain_id: str
    state: ChainState
    sender: str
    event: str
    hazard: Hazard
    severity: Severity
    headline: str
    description: str
    instruction: str
    area_desc: str
    effective: datetime
    expires: datetime
    changed_at: datetime
    version: int
    demo_sample: bool
    history: list[HistoryEntry]


class CardView(BaseModel):
    """Public, read-only card served at /c/:id. Derived fresh on every request."""

    id: str
    kind: Literal["check", "witness"]
    created_at: datetime
    expire_at: datetime
    verdict: Verdict | None = None
    risk: RiskDecision | None = None
    official: OfficialView | None = None
    claim_fields: list[VerificationCheck] = Field(default_factory=list)
    match_reasons: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    witness: IncidentCard | None = None
    ai: AiMeta | None = None
    call_112: Literal["tel:112"] = "tel:112"

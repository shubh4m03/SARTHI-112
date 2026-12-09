"""Verification, CAP registry and decision contracts."""

from datetime import datetime
from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.claims import AiMeta
from app.schemas.enums import Hazard, IncidentType, Status

# ---------------------------------------------------------------- verification


Source = Literal["voice", "text", "image", "gps", "official_alert", "registry", "witnesses", "user"]


class VerificationCheck(BaseModel):
    """The verification result for one claimed field, with its sources and reason."""

    field: str
    claim: str
    status: Status
    sources: list[Source] = Field(default_factory=list)
    reason: str
    evidence: dict[str, object] = Field(default_factory=dict)


class GeoPoint(BaseModel):
    """A latitude/longitude point with optional accuracy in metres."""

    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    accuracy_m: float | None = Field(default=None, ge=0)


# ---------------------------------------------------------------- CAP registry


class MsgType(StrEnum):
    """CAP 1.2 message type."""

    ALERT = "Alert"
    UPDATE = "Update"
    CANCEL = "Cancel"


class Severity(StrEnum):
    """CAP 1.2 severity level."""

    EXTREME = "Extreme"
    SEVERE = "Severe"
    MODERATE = "Moderate"
    MINOR = "Minor"
    UNKNOWN = "Unknown"


class CapMessage(BaseModel):
    """The fields of a CAP 1.2 message that SARTHI-112 uses."""

    identifier: str
    sender: str
    sent: datetime
    msg_type: MsgType
    references: str | None = None
    hazard: Hazard
    event: str
    severity: Severity = Severity.UNKNOWN
    headline: str
    description: str = ""
    instruction: str = ""
    area_desc: str
    area_keywords: list[str] = Field(default_factory=list)
    lat: float
    lng: float
    radius_km: float = Field(gt=0, le=500)
    effective: datetime
    expires: datetime
    # When the message enters the chain. None means at `sent`. A pre-staged message (the
    # self-running demo writes all of its messages up front) is invisible until this time.
    effective_at: datetime | None = None


class AlertChain(BaseModel):
    """An ordered chain of CAP messages for one alert (original, updates, cancel)."""

    chain_id: str
    messages: list[CapMessage] = Field(min_length=1)
    demo_sample: bool = True


class ChainState(StrEnum):
    """Derived state of an alert chain."""

    ACTIVE = "ACTIVE"
    UPDATED = "UPDATED"
    CANCELLED = "CANCELLED"
    EXPIRED = "EXPIRED"
    UPCOMING = "UPCOMING"


class ChainStatus(BaseModel):
    """Derived status of an alert chain: state, current message and integrity."""

    chain_id: str
    state: ChainState
    current: CapMessage  # the latest non-cancel message: what the alert said
    cancel: CapMessage | None = None  # the Cancel message, when the chain is cancelled
    original: CapMessage
    version: int  # number of valid messages applied
    changed_at: datetime
    integrity_ok: bool
    demo_sample: bool


# ---------------------------------------------------------------- decisions


class Priority(StrEnum):
    """Priority of a witness incident card."""

    CRITICAL = "CRITICAL"
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"


class Verdict(StrEnum):
    """Check-mode verdict on a forwarded message against the official registry."""

    OFFICIAL_ACTIVE = "OFFICIAL_ACTIVE"
    OFFICIAL_UPDATED = "OFFICIAL_UPDATED"
    OFFICIAL_CANCELLED = "OFFICIAL_CANCELLED"
    OFFICIAL_EXPIRED = "OFFICIAL_EXPIRED"
    OFFICIAL_UPCOMING = "OFFICIAL_UPCOMING"
    NO_OFFICIAL_MATCH = "NO_OFFICIAL_MATCH"
    CANNOT_CHECK = "CANNOT_CHECK"  # fail-closed


class Action(StrEnum):
    """What the user should do about a forwarded message."""

    FOLLOW_OFFICIAL = "FOLLOW_OFFICIAL"
    STAND_DOWN = "STAND_DOWN"
    DO_NOT_FORWARD = "DO_NOT_FORWARD"
    CALL_112_IF_DANGER = "CALL_112_IF_DANGER"


class RiskDecision(BaseModel):
    """Recommended action and tone for a card; the Call 112 action is always present."""

    action: Action
    tone: Literal["urgent", "caution", "calm"]
    share_ok: bool
    reasons: list[str]
    # The Call 112 action is a constant of every decision. Nothing may turn it off.
    call_112: Literal["tel:112"] = "tel:112"


class ClarifyingQuestion(BaseModel):
    """A follow-up question for a missing field, with text per language."""

    id: str
    text: dict[str, str]  # en / hi / pa
    field: str


class FirstAid(BaseModel):
    """Attributed first-aid steps, keyed by language."""

    id: str
    attribution: dict[str, str]
    steps: dict[str, list[str]]


class IncidentCard(BaseModel):
    """Witness-mode card: verified fields, priority, operator script and first aid."""

    incident_type: IncidentType
    priority: Priority
    fields: list[VerificationCheck]
    operator_script: dict[str, str]
    first_aid: FirstAid
    clarifying_question: ClarifyingQuestion | None = None
    location: GeoPoint | None = None
    warnings: list[str] = Field(default_factory=list)
    generated_at: datetime
    ai: AiMeta | None = None
    call_112: Literal["tel:112"] = "tel:112"

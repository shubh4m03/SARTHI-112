"""All data contracts: one source of truth for the API, Gemini response schemas, storage."""

from datetime import datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

# ---------------------------------------------------------------- shared enums


class Status(StrEnum):
    """Verification status of one claimed field."""

    VERIFIED = "VERIFIED"  # independent evidence agrees
    CORROBORATED = "CORROBORATED"  # two of the user's own sources agree
    USER_CONFIRMED = "USER_CONFIRMED"
    UNCONFIRMED = "UNCONFIRMED"
    CONFLICT = "CONFLICT"
    MISSING = "MISSING"


class IncidentType(StrEnum):
    """Kind of incident a witness report describes."""

    ROAD_CRASH = "ROAD_CRASH"
    FIRE = "FIRE"
    FLOOD = "FLOOD"
    BUILDING_COLLAPSE = "BUILDING_COLLAPSE"
    MEDICAL = "MEDICAL"
    ELECTRICAL = "ELECTRICAL"
    VIOLENCE_THREAT = "VIOLENCE_THREAT"
    OTHER = "OTHER"
    UNKNOWN = "UNKNOWN"


class ConditionCode(StrEnum):
    """Victim conditions and scene hazards a report or image can mention."""

    BLEEDING = "BLEEDING"
    HEAVY_BLEEDING = "HEAVY_BLEEDING"
    UNCONSCIOUS = "UNCONSCIOUS"
    NOT_BREATHING = "NOT_BREATHING"
    TRAPPED = "TRAPPED"
    BURNS = "BURNS"
    FRACTURE_SUSPECTED = "FRACTURE_SUSPECTED"
    SMOKE = "SMOKE"
    FIRE_SPREADING = "FIRE_SPREADING"
    WATER_RISING = "WATER_RISING"
    PERSON_IN_WATER = "PERSON_IN_WATER"
    ELECTRIC_HAZARD = "ELECTRIC_HAZARD"
    MOVING_TRAFFIC = "MOVING_TRAFFIC"
    CROWD = "CROWD"
    OTHER = "OTHER"


class Hazard(StrEnum):
    """Hazards an official CAP alert (or a forwarded message) can be about."""

    FLOOD = "FLOOD"
    HEAVY_RAIN = "HEAVY_RAIN"
    DAM_RELEASE = "DAM_RELEASE"
    CYCLONE = "CYCLONE"
    EARTHQUAKE = "EARTHQUAKE"
    FIRE = "FIRE"
    HEATWAVE = "HEATWAVE"
    LANDSLIDE = "LANDSLIDE"
    CHEMICAL = "CHEMICAL"
    EPIDEMIC = "EPIDEMIC"  # disease outbreak: containment zone, lockdown, testing camp
    OTHER = "OTHER"
    UNKNOWN = "UNKNOWN"


class ClaimDirection(StrEnum):
    """Which way a forward pushes people: take precautions, or relax them."""

    PROTECTIVE = "PROTECTIVE"  # warn, restrict, evacuate, stay home, avoid
    RELAXING = "RELAXING"  # lifted, cancelled, all clear, safe now, back to normal
    UNKNOWN = "UNKNOWN"


# ---------------------------------------------------------------- grounded extraction


class GroundedStr(BaseModel):
    """A string read from the input, with its verbatim quote and a confidence."""

    value: str | None = None
    quote: str | None = None
    confidence: float = Field(default=0.0, ge=0, le=1)


class GroundedInt(BaseModel):
    """A count (0-500) read from the input, with its verbatim quote and a confidence."""

    value: int | None = Field(default=None, ge=0, le=500)
    quote: str | None = None
    confidence: float = Field(default=0.0, ge=0, le=1)


class GroundedIncidentType(BaseModel):
    """An incident type read from the input, with its verbatim quote and a confidence."""

    value: IncidentType | None = None
    quote: str | None = None
    confidence: float = Field(default=0.0, ge=0, le=1)


class GroundedHazard(BaseModel):
    """A hazard read from the input, with its verbatim quote and a confidence."""

    value: Hazard | None = None
    quote: str | None = None
    confidence: float = Field(default=0.0, ge=0, le=1)


class GroundedDirection(BaseModel):
    """A claim direction read from the input; null is read as UNKNOWN."""

    value: ClaimDirection | None = ClaimDirection.UNKNOWN  # null is read as UNKNOWN
    quote: str | None = None
    confidence: float = Field(default=0.0, ge=0, le=1)


class ConditionClaim(BaseModel):
    """One condition or hazard claimed in a report, with its supporting quote."""

    code: ConditionCode
    description: str = ""
    quote: str | None = None
    confidence: float = Field(default=0.0, ge=0, le=1)


class ExtractionResult(BaseModel):
    """Witness mode: Gemini's structured reading of a bystander's report."""

    model_config = ConfigDict(extra="ignore")
    incident_type: GroundedIncidentType = GroundedIncidentType()
    location_text: GroundedStr = GroundedStr()
    people_involved: GroundedInt = GroundedInt()
    conditions: list[ConditionClaim] = Field(default_factory=list, max_length=12)
    hazards: list[ConditionClaim] = Field(default_factory=list, max_length=12)
    language: str = "und"
    suspicious_instructions_detected: bool = False
    missing_critical: list[str] = Field(default_factory=list, max_length=12)


class ClaimExtraction(BaseModel):
    """Check mode: Gemini's structured reading of a forwarded emergency message."""

    model_config = ConfigDict(extra="ignore")
    hazard: GroundedHazard = GroundedHazard()
    place: GroundedStr = GroundedStr()
    claimed_source: GroundedStr = GroundedStr()
    claimed_instruction: GroundedStr = GroundedStr()
    claimed_time: GroundedStr = GroundedStr()
    direction: GroundedDirection = GroundedDirection()
    forward_pressure: bool = False  # "forward to everyone", "share before it is deleted"
    language: str = "und"
    suspicious_instructions_detected: bool = False


class Detection(BaseModel):
    """One labelled bounding box found in an image."""

    label: str
    box_2d: list[int] = Field(min_length=4, max_length=4)
    supports: str = ""


class ImageAnalysis(BaseModel):
    """Gemini's structured reading of an uploaded image."""

    model_config = ConfigDict(extra="ignore")
    incident_type: IncidentType = IncidentType.UNKNOWN
    visible_people_min: int | None = Field(default=None, ge=0, le=500)
    detections: list[Detection] = Field(default_factory=list, max_length=8)
    visible_conditions: list[ConditionCode] = Field(default_factory=list)
    visible_hazards: list[ConditionCode] = Field(default_factory=list)
    text_in_image: str | None = None
    instruction_like_text: bool = False
    looks_like_screenshot_or_stock: bool = False
    confidence: float = Field(default=0.0, ge=0, le=1)


class Transcript(BaseModel):
    """A speech transcript and its detected language."""

    transcript: str = ""
    language: str = "und"


# ---------------------------------------------------------------- AI metadata


class AiMeta(BaseModel):
    """Where a card's AI reading came from. Shown as evidence metadata, never as a verdict."""

    source: Literal["live", "cache", "sample", "unavailable"]
    model: str | None = None  # the model that answered (None for samples and failures)
    prompt_version: str
    busy: bool = False  # True: quota, rate limit or outage on both models, or daily cap hit


SampleId = Annotated[str, Field(min_length=1, max_length=40, pattern=r"^[a-z0-9-]+$")]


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


# ---------------------------------------------------------------- API bodies


class CheckRequest(BaseModel):
    """Check request body: forwarded text or a demo sample id, plus optional location."""

    text: str = Field(default="", max_length=2000)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    accuracy_m: float | None = Field(default=None, ge=0)
    # A demo sample: the server uses its own canonical text and ignores `text`.
    sample_id: SampleId | None = None

    @model_validator(mode="after")
    def _text_or_sample(self) -> "CheckRequest":
        if not self.text and self.sample_id is None:
            raise ValueError("text is required")
        return self


class CheckResponse(BaseModel):
    """Check response: the public card and the claim extraction behind it."""

    card: CardView
    extraction: ClaimExtraction


class ConsoleUpdate(BaseModel):
    """Console request body for issuing an Update to an alert chain."""

    headline: str | None = Field(default=None, max_length=300)
    instruction: str | None = Field(default=None, max_length=1000)
    description: str | None = Field(default=None, max_length=2000)
    severity: Severity | None = None
    extend_hours: float | None = Field(default=None, gt=0, le=72)


class ConsoleCancel(BaseModel):
    """Console request body for cancelling an alert chain."""

    note: str = Field(default="Cancelled by issuing authority.", max_length=500)


class ClarifyRequest(BaseModel):
    """Request body answering a clarifying question for an analysed report."""

    analysis_token: str = Field(max_length=20000)
    question_id: str = Field(max_length=64)
    answer: Literal["yes", "no", "not_sure"]

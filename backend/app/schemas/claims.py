"""Grounded extraction and AI metadata contracts."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.enums import ClaimDirection, ConditionCode, Hazard, IncidentType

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

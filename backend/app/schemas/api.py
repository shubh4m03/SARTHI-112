"""API request/response bodies."""

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.schemas.cards import CardView
from app.schemas.claims import ClaimExtraction, SampleId
from app.schemas.incident import Severity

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

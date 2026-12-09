"""Headline storage and API models. Every text field is length-capped on the way in."""

from datetime import datetime
from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field

TITLE_MAX = 120
SUMMARY_MAX = 280
LOCALITY_MAX = 80
NOTE_MAX = 200
DEMO_AUTHORITY = "Demo DDMA (SIMULATED)"


def cap(limit: int) -> BeforeValidator:
    """Trim and truncate text (stored verbatim otherwise: escaping is the client's job)."""

    def _cap(value: object) -> object:
        return value.strip()[:limit] if isinstance(value, str) else value

    return BeforeValidator(_cap)


Title = Annotated[str, cap(TITLE_MAX), Field(min_length=1)]
Summary = Annotated[str, cap(SUMMARY_MAX)]
Locality = Annotated[str, cap(LOCALITY_MAX)]
Note = Annotated[str, cap(NOTE_MAX)]


class HeadlineKind(StrEnum):
    """Who issued a headline: an authority notice or a moderated community draft."""

    OFFICIAL = "OFFICIAL"
    COMMUNITY = "COMMUNITY"


class Moderation(StrEnum):
    """Moderation state of a headline."""

    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class HeadlinePriority(StrEnum):
    """Headline priority, used to rank the public feed."""

    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class HeadlineStatus(StrEnum):
    """Status derived on read from the linked chain and the clock."""

    VERIFIED = "VERIFIED"
    SUPERSEDED = "SUPERSEDED"
    REVOKED = "REVOKED"
    EXPIRED = "EXPIRED"


class DraftCheck(BaseModel):
    """A source card field and its verification status at draft time."""

    field: str
    status: str


class Headline(BaseModel):
    """Stored row.

    Holds no transcript, photo, exact coordinates or reporter identity; the source card is
    referenced only by the hash of its share id.
    """

    id: str
    kind: HeadlineKind
    title: Title
    summary: Summary = ""
    locality_text: Locality = ""
    incident_type: str | None = None
    priority: HeadlinePriority
    moderation: Moderation
    moderation_note: Note | None = None
    submitted_at: datetime
    approved_at: datetime | None = None
    expires_at: datetime
    authority_label: str = DEMO_AUTHORITY
    simulated: bool = True
    linked_chain_id: str | None = None
    linked_version: int | None = None  # chain version the notice was written against
    linked_card_hash: str | None = None
    draft_checks: list[DraftCheck] = Field(default_factory=list)
    seed: bool = False


class ModerationEntry(BaseModel):
    """Audit log entry for a console create, approve or reject action."""

    action: Literal["APPROVE", "REJECT", "CREATE"]
    headline_id: str
    at: datetime
    authority_label: str


class ReplacedBy(BaseModel):
    """Title of the official update that superseded a headline."""

    title: str


class HeadlineView(BaseModel):
    """Public headline as served in the feed."""

    id: str
    kind: HeadlineKind
    title: str
    summary: str
    locality_text: str
    incident_type: str | None
    priority: HeadlinePriority
    status: HeadlineStatus
    replaced_by: ReplacedBy | None
    linked_card_id: str | None
    approved_at: datetime
    expires_at: datetime
    authority_label: str
    simulated: bool
    resolved_by_reporter: bool


class ConsoleHeadlineView(HeadlineView):
    """Headline view plus the moderation fields shown in the console."""

    moderation: Moderation
    moderation_note: str | None
    submitted_at: datetime
    draft_checks: list[DraftCheck]


class SubmitRequest(BaseModel):
    """Request to submit a card as a community headline draft."""

    card_id: str = Field(min_length=1, max_length=64)


class ApproveRequest(BaseModel):
    """Request to approve a pending headline, with its lifetime in minutes."""

    expires_in_min: int = Field(default=120, ge=10, le=1440)


class RejectRequest(BaseModel):
    """Request to reject a pending headline, with an optional note."""

    note: str = Field(default="", max_length=200)


class CreateRequest(BaseModel):
    """Console request to publish an official headline directly."""

    title: Annotated[str, Field(max_length=2000), cap(TITLE_MAX), Field(min_length=1)]
    summary: Annotated[str, Field(max_length=4000), cap(SUMMARY_MAX)] = ""
    locality_text: Annotated[str, Field(max_length=1000), cap(LOCALITY_MAX)] = ""
    incident_type: str | None = Field(default=None, max_length=40)
    priority: HeadlinePriority = HeadlinePriority.MEDIUM
    expires_in_min: int = Field(default=120, ge=10, le=1440)
    linked_chain_id: str | None = Field(default=None, max_length=64)

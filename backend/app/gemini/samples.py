"""Demo samples: canonical texts and recorded extraction fixtures (app/data/fixtures.json).

With a sample_id the server uses its own canonical text, never the client's. The fixture
replaces only the Gemini step: grounding, registry matching and rules run exactly as live.
"""

import json
from collections.abc import Callable
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Any, Literal

from fastapi import HTTPException
from pydantic import BaseModel

from app.gemini.guard import prefer_fixtures
from app.gemini.structured import Outcome, sample_meta
from app.repo import Repo
from app.schemas import ClaimExtraction, ExtractionResult

FIXTURES = Path(__file__).resolve().parent.parent / "data" / "fixtures.json"
Mode = Literal["check", "witness"]


@dataclass(frozen=True)
class Sample:
    """One demo sample: its mode, canonical text and recorded extraction."""

    id: str
    mode: Mode
    text: str
    extraction: dict[str, Any]


@cache
def all_samples() -> dict[str, Sample]:
    """Every demo sample from the fixtures file, by id (loaded once)."""
    raw = json.loads(FIXTURES.read_text(encoding="utf-8"))["samples"]
    return {
        k: Sample(id=k, mode=v["mode"], text=v["text"], extraction=v["extraction"])
        for k, v in raw.items()
    }


def get_sample(sample_id: str, mode: Mode) -> Sample:
    """The sample for this mode, or HTTP 422 for an unknown id."""
    sample = all_samples().get(sample_id)
    if sample is None or sample.mode != mode:
        raise HTTPException(status_code=422, detail="Unknown sample.")
    return sample


def check_recorded(sample: Sample) -> Outcome[ClaimExtraction]:
    """The sample's recorded Check extraction, labelled as a sample."""
    return Outcome(ClaimExtraction.model_validate(sample.extraction), sample_meta())


def witness_recorded(sample: Sample) -> Outcome[ExtractionResult]:
    """The sample's recorded Witness extraction, labelled as a sample."""
    return Outcome(ExtractionResult.model_validate(sample.extraction), sample_meta())


async def check_fixture(sample: Sample, repo: Repo) -> Outcome[ClaimExtraction] | None:
    """The recorded Check extraction when fixtures are preferred now, else None (go live)."""
    if not await prefer_fixtures(repo):
        return None
    return check_recorded(sample)


async def witness_fixture(sample: Sample, repo: Repo) -> Outcome[ExtractionResult] | None:
    """The recorded Witness extraction when fixtures are preferred now, else None (go live)."""
    if not await prefer_fixtures(repo):
        return None
    return witness_recorded(sample)


def busy_fallback[T: BaseModel](
    outcome: Outcome[T], sample: Sample | None, recorded: Callable[[Sample], Outcome[T]]
) -> Outcome[T]:
    """A sample whose live call came back "AI busy" serves its recorded fixture instead.

    Busy means Google 429 on both models, or the daily cap. The app's own counter can read
    low while Google's quota (which resets at midnight Pacific, not IST) is already spent.
    """
    if sample is not None and outcome.value is None and outcome.ai.busy:
        return recorded(sample)
    return outcome

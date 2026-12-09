"""Demo samples: canonical texts and recorded extraction fixtures (app/data/fixtures.json).

With a sample_id the server uses its own canonical text, never the client's. The fixture
replaces only the Gemini step: grounding, registry matching and rules run exactly as live.
"""

import json
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Any, Literal

from fastapi import HTTPException

from app.gemini.guard import prefer_fixtures
from app.gemini.structured import Outcome, sample_meta
from app.repo import Repo
from app.schemas import ClaimExtraction, ExtractionResult

FIXTURES = Path(__file__).resolve().parent.parent / "data" / "fixtures.json"
Mode = Literal["check", "witness"]


@dataclass(frozen=True)
class Sample:
    id: str
    mode: Mode
    text: str
    extraction: dict[str, Any]


@cache
def all_samples() -> dict[str, Sample]:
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


async def check_fixture(sample: Sample, repo: Repo) -> Outcome[ClaimExtraction] | None:
    """The recorded Check extraction when fixtures are preferred now, else None (go live)."""
    if not await prefer_fixtures(repo):
        return None
    return Outcome(ClaimExtraction.model_validate(sample.extraction), sample_meta())


async def witness_fixture(sample: Sample, repo: Repo) -> Outcome[ExtractionResult] | None:
    if not await prefer_fixtures(repo):
        return None
    return Outcome(ExtractionResult.model_validate(sample.extraction), sample_meta())

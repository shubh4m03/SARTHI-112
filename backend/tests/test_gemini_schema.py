"""The schema sent to Gemini carries no value bounds; Pydantic still enforces them on answers."""

import json
from typing import Any

import pytest
from pydantic import BaseModel, Field, ValidationError

from app.gemini.structured import _BOUND_KEYWORDS, _parse, gemini_schema
from app.schemas import ClaimExtraction, ExtractionResult, ImageAnalysis, Transcript

TASK_MODELS = [ClaimExtraction, ExtractionResult, ImageAnalysis, Transcript]


def keywords(node: Any, names: bool = False) -> set[str]:
    """Every schema keyword in the tree, skipping field and $defs names."""
    found: set[str] = set()
    if isinstance(node, dict):
        for k, v in node.items():
            if not names:
                found.add(k)
            found |= keywords(v, names=not names and k in {"properties", "$defs"})
    elif isinstance(node, list):
        for v in node:
            found |= keywords(v)
    return found


@pytest.mark.parametrize("model", TASK_MODELS)
def test_task_schemas_sent_to_gemini_have_no_bounds(model: type[BaseModel]) -> None:
    sent = gemini_schema(model)
    assert keywords(sent).isdisjoint(_BOUND_KEYWORDS)
    # Structure survives: same fields and the same type definitions.
    full = model.model_json_schema()
    assert sent["properties"].keys() == full["properties"].keys()
    assert sent.get("$defs", {}).keys() == full.get("$defs", {}).keys()


class Bounded(BaseModel):
    title: str = Field(max_length=5)  # a field named like a keyword must be kept
    format: int = Field(ge=0, le=3)
    items: list[int] = Field(default_factory=list, max_length=2)


def test_field_names_that_look_like_keywords_are_kept() -> None:
    sent = gemini_schema(Bounded)
    assert set(sent["properties"]) == {"title", "format", "items"}
    assert "maximum" not in json.dumps(sent)
    assert "maxLength" not in json.dumps(sent)


def test_pydantic_still_rejects_out_of_bounds_answers() -> None:
    assert _parse(Bounded, '{"title": "ok", "format": 1}') is not None
    assert _parse(Bounded, '{"title": "too long", "format": 1}') is None
    assert _parse(Bounded, '{"title": "ok", "format": 9}') is None
    assert _parse(Bounded, '{"title": "ok", "format": 1, "items": [1, 2, 3]}') is None
    with pytest.raises(ValidationError):
        ExtractionResult.model_validate({"conditions": [{"code": "SMOKE", "confidence": 2}]})

"""Schema-validated Gemini calls: validate with Pydantic, retry once with a fix-up, else fail.

A failed Outcome (value None) means "fail closed": callers build a safe card, never a guessed
one. `ai.busy` tells "AI busy" (quota, outage, daily cap) apart from an invalid answer.
"""

import asyncio
import json
from dataclasses import dataclass
from typing import Any

import structlog
from pydantic import BaseModel, ValidationError

from app.gemini.client import LLM, GeminiBusy, GeminiError
from app.gemini.prompts import PROMPT_VERSION
from app.schemas import AiMeta

log = structlog.get_logger()
DEADLINE_S = 35.0  # whole step; the browser's analyze timeout (frontend queue.ts) is longer

# Keywords that only bound values. Gemini 3.x rejects nested bounds with HTTP 400 ("too many
# states for serving"), so they are not sent; Pydantic still enforces every one on the answer.
_BOUND_KEYWORDS = frozenset(
    {
        "minimum",
        "maximum",
        "exclusiveMinimum",
        "exclusiveMaximum",
        "minItems",
        "maxItems",
        "minLength",
        "maxLength",
        "pattern",
        "format",
        "title",
        "default",
    }
)
_NAME_MAPS = frozenset({"properties", "$defs"})  # keys here are field or type names, not keywords

FIX_SCHEMA = (
    "Your previous answer did not match the required JSON schema. "
    "Answer again with JSON only, matching the schema exactly. Use null for unknown values."
)


@dataclass(frozen=True)
class Outcome[T: BaseModel]:
    """A validated answer (None means fail closed) plus the AI metadata for the card."""

    value: T | None
    ai: AiMeta


def unavailable(*, busy: bool) -> AiMeta:
    """AI metadata for a step with no usable answer; `busy` marks quota/outage/cap."""
    return AiMeta(source="unavailable", model=None, prompt_version=PROMPT_VERSION, busy=busy)


def sample_meta() -> AiMeta:
    """AI metadata for an answer served from a recorded demo sample."""
    return AiMeta(source="sample", model=None, prompt_version=PROMPT_VERSION)


def wrap_user_text(text: str) -> str:
    """User content goes inside delimiters, as data. Delimiter look-alikes are neutralised."""
    safe = text.replace("<user_report>", "").replace("</user_report>", "")
    return f"<user_report>\n{safe}\n</user_report>"


def gemini_schema(model: type[BaseModel]) -> dict[str, Any]:
    """The model's JSON schema without value bounds, for Gemini's constrained decoding."""

    def strip(node: Any, names: bool = False) -> Any:
        if isinstance(node, dict):
            return {
                k: strip(v, names=not names and k in _NAME_MAPS)
                for k, v in node.items()
                if names or k not in _BOUND_KEYWORDS
            }
        if isinstance(node, list):
            return [strip(v) for v in node]
        return node

    result: dict[str, Any] = strip(model.model_json_schema())
    return result


def _parse[T: BaseModel](model: type[T], raw: str) -> T | None:
    try:
        return model.model_validate(json.loads(raw))
    except (ValidationError, json.JSONDecodeError, TypeError):
        return None


async def structured[T: BaseModel](
    llm: LLM, *, task: str, system: str, parts: list[Any], model: type[T]
) -> Outcome[T]:
    """One step, ended after DEADLINE_S in total (primary, fallback and fix-up together).

    The browser waits longer than this for /witness/analyze, so a slow Gemini never makes
    it give up, keep the draft and re-send it (spending the counted attempts again).
    """
    try:
        async with asyncio.timeout(DEADLINE_S):
            return await _structured(llm, task=task, system=system, parts=parts, model=model)
    except TimeoutError:
        log.warning("structured_failed", task=task, reason="deadline")
        return Outcome(None, unavailable(busy=True))


async def _structured[T: BaseModel](
    llm: LLM, *, task: str, system: str, parts: list[Any], model: type[T]
) -> Outcome[T]:
    schema = gemini_schema(model)
    attempt_parts = list(parts)
    for attempt in range(2):
        try:
            answer = await llm.generate_json(
                task=task,
                system=system,
                parts=attempt_parts,
                schema=schema,
                accept=lambda raw: _parse(model, raw) is not None,
            )
        except GeminiBusy:
            log.warning("structured_failed", task=task, reason="busy")
            return Outcome(None, unavailable(busy=True))
        except GeminiError:
            log.warning("structured_failed", task=task, reason="gemini_error")
            return Outcome(None, unavailable(busy=False))
        value = _parse(model, answer.text)
        if value is not None:
            meta = AiMeta(source=answer.source, model=answer.model, prompt_version=PROMPT_VERSION)
            return Outcome(value, meta)
        log.warning("structured_invalid", task=task, attempt=attempt)
        attempt_parts = [*parts, FIX_SCHEMA]
    return Outcome(None, unavailable(busy=False))

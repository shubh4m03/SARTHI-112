"""Schema-validated Gemini calls: validate with Pydantic, retry once with a fix-up, else fail.

A failed Outcome (value None) means "fail closed": callers build a safe card, never a guessed
one. `ai.busy` tells "AI busy" (quota, outage, daily cap) apart from an invalid answer.
"""

import json
from dataclasses import dataclass
from typing import Any

import structlog
from pydantic import BaseModel, ValidationError

from app.gemini.client import LLM, GeminiBusy, GeminiError
from app.gemini.prompts import PROMPT_VERSION
from app.schemas import AiMeta

log = structlog.get_logger()

FIX_SCHEMA = (
    "Your previous answer did not match the required JSON schema. "
    "Answer again with JSON only, matching the schema exactly. Use null for unknown values."
)


@dataclass(frozen=True)
class Outcome[T: BaseModel]:
    value: T | None
    ai: AiMeta


def unavailable(*, busy: bool) -> AiMeta:
    return AiMeta(source="unavailable", model=None, prompt_version=PROMPT_VERSION, busy=busy)


def sample_meta() -> AiMeta:
    return AiMeta(source="sample", model=None, prompt_version=PROMPT_VERSION)


def wrap_user_text(text: str) -> str:
    """User content goes inside delimiters, as data. Delimiter look-alikes are neutralised."""
    safe = text.replace("<user_report>", "").replace("</user_report>", "")
    return f"<user_report>\n{safe}\n</user_report>"


def _parse[T: BaseModel](model: type[T], raw: str) -> T | None:
    try:
        return model.model_validate(json.loads(raw))
    except (ValidationError, json.JSONDecodeError, TypeError):
        return None


async def structured[T: BaseModel](
    llm: LLM, *, task: str, system: str, parts: list[Any], model: type[T]
) -> Outcome[T]:
    schema = model.model_json_schema()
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

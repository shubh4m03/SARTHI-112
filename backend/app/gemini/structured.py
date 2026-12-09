"""Schema-validated Gemini calls: validate with Pydantic, retry once with a fix-up, else None.

`None` means "fail closed": callers build a safe card, never a guessed one.
"""

import json
from typing import Any, TypeVar

import structlog
from pydantic import BaseModel, ValidationError

from app.gemini.client import LLM, GeminiError

log = structlog.get_logger()
T = TypeVar("T", bound=BaseModel)

FIX_SCHEMA = (
    "Your previous answer did not match the required JSON schema. "
    "Answer again with JSON only, matching the schema exactly. Use null for unknown values."
)


def wrap_user_text(text: str) -> str:
    """User content goes inside delimiters, as data. Delimiter look-alikes are neutralised."""
    safe = text.replace("<user_report>", "").replace("</user_report>", "")
    return f"<user_report>\n{safe}\n</user_report>"


async def structured[T: BaseModel](
    llm: LLM, *, task: str, system: str, parts: list[Any], model: type[T]
) -> T | None:
    schema = model.model_json_schema()
    attempt_parts = list(parts)
    for attempt in range(2):
        try:
            raw = await llm.generate_json(
                task=task, system=system, parts=attempt_parts, schema=schema
            )
            return model.model_validate(json.loads(raw))
        except GeminiError:
            log.warning("structured_failed", task=task, reason="gemini_error")
            return None
        except (ValidationError, json.JSONDecodeError, TypeError):
            log.warning("structured_invalid", task=task, attempt=attempt)
            attempt_parts = [*parts, FIX_SCHEMA]
    return None

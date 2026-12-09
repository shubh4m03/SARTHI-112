"""Gemini via the Developer API (key from Secret Manager), or Vertex AI via ADC if no key.

Timeout 20 s, one retry on 429/5xx with jitter, temperature 0.2, minimal thinking.
Never logs prompts or outputs: only timings, token counts and status.
"""

import asyncio
import random
import time
from typing import Any, Protocol

import structlog
from google import genai
from google.genai import errors, types

from app.config import get_settings

log = structlog.get_logger()
TIMEOUT_S = 20.0


class GeminiError(Exception):
    """Any failure to get a usable answer. Callers fail closed."""


class LLM(Protocol):
    async def generate_json(
        self, *, task: str, system: str, parts: list[Any], schema: dict[str, Any]
    ) -> str: ...


def _thinking(model: str) -> types.ThinkingConfig:
    # Gemini 3+ uses thinking levels; 2.5 Flash uses a budget (0 = off).
    if model.startswith("gemini-2"):
        return types.ThinkingConfig(thinking_budget=0)
    return types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL)


class GeminiClient:
    def __init__(self) -> None:
        s = get_settings()
        self.model = s.gemini_model
        if s.gemini_api_key:
            # Gemini Developer API. The key comes from Secret Manager (`gemini-api-key`).
            self._client = genai.Client(api_key=s.gemini_api_key.get_secret_value())
        else:  # Vertex AI through ADC, if a deployment prefers it
            self._client = genai.Client(
                vertexai=True, project=s.google_cloud_project, location=s.google_cloud_location
            )

    async def check_model(self) -> bool:
        try:
            await asyncio.wait_for(self._client.aio.models.get(model=self.model), TIMEOUT_S)
            return True
        except Exception as exc:
            log.error("gemini_model_unavailable", model=self.model, error_type=type(exc).__name__)
            return False

    async def generate_json(
        self, *, task: str, system: str, parts: list[Any], schema: dict[str, Any]
    ) -> str:
        config = types.GenerateContentConfig(
            system_instruction=system,
            temperature=0.2,
            response_mime_type="application/json",
            response_json_schema=schema,
            thinking_config=_thinking(self.model),
        )
        for attempt in range(2):
            start = time.perf_counter()
            try:
                resp = await asyncio.wait_for(
                    self._client.aio.models.generate_content(
                        model=self.model, contents=parts, config=config
                    ),
                    TIMEOUT_S,
                )
            except (errors.ServerError, errors.ClientError, TimeoutError) as exc:
                code = getattr(exc, "code", None)
                retryable = isinstance(exc, TimeoutError) or code == 429 or (code or 0) >= 500
                log.warning("gemini_error", task=task, attempt=attempt, code=code)
                if attempt == 0 and retryable:
                    await asyncio.sleep(0.4 + random.random() * 0.6)  # noqa: S311 - jitter
                    continue
                raise GeminiError(task) from exc
            usage = resp.usage_metadata
            log.info(
                "gemini_call",
                task=task,
                model=self.model,
                latency_ms=round((time.perf_counter() - start) * 1000),
                tokens_in=getattr(usage, "prompt_token_count", None),
                tokens_out=getattr(usage, "candidates_token_count", None),
            )
            if not resp.text:
                raise GeminiError(task)
            return resp.text
        raise GeminiError(task)  # pragma: no cover


_llm: LLM | None = None


def get_llm() -> LLM:
    global _llm
    if _llm is None:
        _llm = GeminiClient()
    return _llm


def set_llm(llm: LLM | None) -> None:
    global _llm
    _llm = llm

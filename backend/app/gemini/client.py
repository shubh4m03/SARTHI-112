"""Gemini through the Developer API (free tier, GEMINI_API_KEY). No Vertex AI, no Cloud.

One analysis step = one call to the primary model. On quota, rate limit, 5xx, timeout or a
transport failure it retries ONCE on the fallback model (never the same model), then raises
GeminiBusy.
Every attempt is counted against the daily cap first; answers are cached for 10 minutes.
Config: temperature 0.2, JSON mime type + response schema, minimal thinking
(budget 0 on 2.x models, MINIMAL level on 3.x).
Never logs prompts or outputs: only task, model, latency, token counts and status code.
"""

import asyncio
import time
from collections.abc import Callable
from typing import Any, Literal, NamedTuple, Protocol

import httpx
import structlog
from google import genai
from google.genai import errors, types

from app.config import get_settings
from app.gemini import guard

log = structlog.get_logger()
TIMEOUT_S = 20.0


class GeminiError(Exception):
    """Any failure to get a usable answer. Callers fail closed."""


class GeminiBusy(GeminiError):
    """Quota, rate limit, outage or timeout on every model, or the daily cap is reached."""


class _Retryable(Exception):
    """One attempt failed in a way the other model may not (429, quota, 5xx, timeout)."""

    def __init__(self, code: int | None) -> None:
        super().__init__(code)
        self.code = code


class Answer(NamedTuple):
    """One model answer: raw JSON text, the model that produced it, and live or cache."""

    text: str
    model: str  # the model that answered (for a cache hit: the model whose answer it was)
    source: Literal["live", "cache"] = "live"


class LLM(Protocol):
    """Anything that can answer a prompt with schema-constrained JSON (real or fake)."""

    async def generate_json(
        self,
        *,
        task: str,
        system: str,
        parts: list[Any],
        schema: dict[str, Any],
        accept: Callable[[str], bool] | None = None,
    ) -> Answer:
        """Return a JSON answer for `parts` under `system`, constrained by `schema`."""
        ...


def _thinking(model: str) -> types.ThinkingConfig:
    # Gemini 2.5 Flash and Flash-Lite take a budget: 0 turns thinking off (cheapest, fastest).
    if model.startswith("gemini-2"):
        return types.ThinkingConfig(thinking_budget=0)
    return types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL)


def build_config(model: str, system: str, schema: dict[str, Any]) -> types.GenerateContentConfig:
    """Generation config: temperature 0.2, JSON output under `schema`, minimal thinking."""
    return types.GenerateContentConfig(
        system_instruction=system,
        temperature=0.2,
        response_mime_type="application/json",
        response_json_schema=schema,
        thinking_config=_thinking(model),
    )


def _is_retryable(exc: BaseException) -> bool:
    # Timeouts and transport failures (DNS, connect, reset, httpx timeouts) are outages:
    # the other model may still answer, and if not the result is "busy", not "invalid".
    if isinstance(exc, (TimeoutError, httpx.TransportError, ConnectionError)):
        return True
    if isinstance(exc, errors.APIError):
        if exc.code == 404:
            # Model not found on this API version or retired: the fallback model may exist.
            log.warning("model_not_found", status_code=404)
            return True
        status = (exc.status or "").upper()
        message = (exc.message or "").lower()
        return (
            exc.code == 429
            or exc.code >= 500
            or status == "RESOURCE_EXHAUSTED"
            or "quota" in message
        )
    return False


class GeminiClient:
    """The real LLM: Gemini Developer API with cache, daily cap and one model fallback."""

    def __init__(self) -> None:
        """Read primary and fallback models from settings; the SDK client is created lazily."""
        s = get_settings()
        self.models = list(dict.fromkeys([s.gemini_model, s.gemini_fallback_model]))
        self.model = self.models[0]
        self.cache = guard.ResponseCache()
        self._client: genai.Client | None = None

    @property
    def client(self) -> genai.Client:
        """The google-genai client, built on first use from the API key and API version."""
        if self._client is None:
            s = get_settings()
            self._client = genai.Client(
                api_key=s.gemini_api_key.get_secret_value(),
                http_options=types.HttpOptions(api_version=s.gemini_api_version),
            )
        return self._client

    async def _send(
        self, *, model: str, task: str, config: types.GenerateContentConfig, parts: list[Any]
    ) -> str:
        """One real API attempt on one model. Tests override this; nothing else calls out."""
        start = time.perf_counter()
        resp = await asyncio.wait_for(
            self.client.aio.models.generate_content(model=model, contents=parts, config=config),
            TIMEOUT_S,
        )
        usage = resp.usage_metadata
        log.info(
            "gemini_call",
            task=task,
            model=model,
            latency_ms=round((time.perf_counter() - start) * 1000),
            tokens_in=getattr(usage, "prompt_token_count", None),
            tokens_out=getattr(usage, "candidates_token_count", None),
            status_code=200,
        )
        if not resp.text:
            raise GeminiError(task)
        return resp.text

    async def _attempt(
        self, *, model: str, task: str, system: str, parts: list[Any], schema: dict[str, Any]
    ) -> str:
        try:
            await guard.reserve_call()
        except guard.DailyCapReached as exc:
            log.warning("gemini_daily_cap", task=task, model=model)
            raise GeminiBusy(task) from exc
        start = time.perf_counter()
        try:
            return await self._send(
                model=model, task=task, config=build_config(model, system, schema), parts=parts
            )
        except GeminiError:
            raise
        except Exception as exc:
            code = getattr(exc, "code", None)
            log.warning(
                "gemini_error",
                task=task,
                model=model,
                latency_ms=round((time.perf_counter() - start) * 1000),
                status_code=code if isinstance(code, int) else None,
                error_type=type(exc).__name__,
            )
            if _is_retryable(exc):
                raise _Retryable(code if isinstance(code, int) else None) from exc
            raise GeminiError(task) from exc

    async def generate_json(
        self,
        *,
        task: str,
        system: str,
        parts: list[Any],
        schema: dict[str, Any],
        accept: Callable[[str], bool] | None = None,
    ) -> Answer:
        """Cache (primary key, then fallback key), then primary, then fallback once.

        `accept` decides whether a live answer is good enough to cache (schema-valid).
        """
        keys = {
            m: guard.cache_key(model=m, system=system, schema=schema, parts=parts)
            for m in self.models
        }
        for m in self.models:
            key = keys[m]
            hit = self.cache.get(key) if key else None
            if hit is not None:
                log.info("gemini_cache_hit", task=task, model=m)
                return Answer(hit, m, "cache")
        for m in self.models:
            try:
                text = await self._attempt(
                    model=m, task=task, system=system, parts=parts, schema=schema
                )
            except _Retryable:
                continue  # the next model, once; none left -> busy
            key = keys[m]
            if key and (accept is None or accept(text)):
                self.cache.put(key, text)
            return Answer(text, m, "live")
        raise GeminiBusy(task)


_llm: LLM | None = None


def get_llm() -> LLM:
    """The process-wide LLM, creating a GeminiClient on first use."""
    global _llm  # noqa: PLW0603  # process-wide singleton client, reset only by tests
    if _llm is None:
        _llm = GeminiClient()
    return _llm


def set_llm(llm: LLM | None) -> None:
    """Replace the process-wide LLM (tests); None makes the next get_llm build a new one."""
    global _llm  # noqa: PLW0603  # process-wide singleton client, reset only by tests
    _llm = llm

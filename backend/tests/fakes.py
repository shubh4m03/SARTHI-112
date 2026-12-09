"""A scripted stand-in for Gemini. Tests never call the network.

FakeLLM is the real GeminiClient (fallback model, cache, daily cap) with only the single
network attempt (`_send`) replaced, so every test exercises the production guards.
"""

import json
from typing import Any

from google.genai import errors, types

from app.gemini.client import GeminiClient, GeminiError


class FakeLLM(GeminiClient):
    def __init__(self, **scripts: list[Any] | Any) -> None:
        # task -> list of outputs (dict -> JSON, str -> raw text, Exception -> raised).
        # Each real attempt (primary or fallback model) consumes one output; the last repeats.
        super().__init__()
        self.scripts = {k: (v if isinstance(v, list) else [v]) for k, v in scripts.items()}
        self.calls: list[dict[str, Any]] = []

    async def _send(
        self, *, model: str, task: str, config: types.GenerateContentConfig, parts: list[Any]
    ) -> str:
        self.calls.append(
            {
                "task": task,
                "model": model,
                "system": config.system_instruction,
                "parts": parts,
                "config": config,
            }
        )
        queue = self.scripts.get(task)
        if not queue:
            raise GeminiError(task)
        out = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(out, BaseException):
            raise out
        return out if isinstance(out, str) else json.dumps(out)


def api_error(code: int, status: str = "", message: str = "") -> errors.APIError:
    """A google-genai error as the SDK raises it (429 -> ClientError, 5xx -> ServerError)."""
    body = {"error": {"code": code, "status": status, "message": message}}
    return errors.ServerError(code, body) if code >= 500 else errors.ClientError(code, body)


def gv(value: Any, quote: str | None, confidence: float = 0.9) -> dict[str, Any]:
    return {"value": value, "quote": quote, "confidence": confidence}


def claim(
    hazard: str | None = "FLOOD",
    hazard_q: str | None = "flood",
    place: str | None = "Ludhiana",
    place_q: str | None = "Ludhiana",
    **extra: Any,
) -> dict[str, Any]:
    return {
        "hazard": gv(hazard, hazard_q),
        "place": gv(place, place_q),
        "claimed_source": gv(None, None),
        "claimed_instruction": gv("evacuate", "ghar khali karo"),
        "claimed_time": gv(None, None),
        "forward_pressure": True,
        "language": "hi-Latn",
        "suspicious_instructions_detected": False,
        **extra,
    }

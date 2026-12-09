"""A scripted stand-in for Gemini. Tests never call the network."""

import json
from typing import Any

from app.gemini.client import GeminiError


class FakeLLM:
    def __init__(self, **scripts: list[Any] | Any) -> None:
        # task -> list of outputs (dict -> JSON, str -> raw text, Exception -> raised)
        self.scripts = {k: (v if isinstance(v, list) else [v]) for k, v in scripts.items()}
        self.calls: list[dict[str, Any]] = []

    async def generate_json(
        self, *, task: str, system: str, parts: list[Any], schema: dict[str, Any]
    ) -> str:
        self.calls.append({"task": task, "system": system, "parts": parts})
        queue = self.scripts.get(task)
        if not queue:
            raise GeminiError(task)
        out = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(out, Exception):
            raise out
        return out if isinstance(out, str) else json.dumps(out)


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

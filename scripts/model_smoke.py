"""Manual check that both configured Gemini models answer a structured request.

Run from backend/ (never in CI: it spends real free-tier quota, two calls in total):

    .venv/Scripts/python ../scripts/model_smoke.py      # Windows
    .venv/bin/python ../scripts/model_smoke.py          # Linux / macOS

GEMINI_API_KEY comes from the environment or backend/.env and is never printed. Model names
come from app.config (GEMINI_MODEL and GEMINI_FALLBACK_MODEL, overridable by env), so they
live in one place. Each model gets ONE call with the production settings: temperature 0.2,
JSON mime type, a response schema and thinking off. The input sentence is SIMULATED.

Output: one line per model, "<model> <latency_ms> PASS|FAIL <reason>".
Exit code: 1 if the primary model fails (the fallback failing is reported but not fatal).
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND))

from google import genai  # noqa: E402
from google.genai import types  # noqa: E402
from pydantic import SecretStr, ValidationError  # noqa: E402
from pydantic_settings import BaseSettings, SettingsConfigDict  # noqa: E402

from app.config import Settings  # noqa: E402

TIMEOUT_MS = 20_000
SENTENCE = "SIMULATED: Sutlej ka paani badh raha hai, Ludhiana mein flood aa gaya."
SYSTEM = (
    "Extract the hazard and the place from the user's message. "
    "Copy the place exactly as written. Answer only with JSON."
)
SCHEMA = {
    "type": "object",
    "properties": {
        "hazard": {"type": "string", "enum": ["FLOOD", "FIRE", "ROAD_CRASH", "OTHER"]},
        "place": {"type": "string"},
    },
    "required": ["hazard", "place"],
}


def _default(field: str) -> str:
    info = Settings.model_fields.get(field)
    if info is None or not isinstance(info.default, str):
        raise SystemExit(f"app.config.Settings has no string field {field!r}")
    return info.default


class SmokeSettings(BaseSettings):
    """Only what this script needs, so the app's other required secrets are not demanded here."""

    model_config = SettingsConfigDict(env_file=BACKEND / ".env", extra="ignore")

    gemini_api_key: SecretStr
    gemini_model: str = _default("gemini_model")
    gemini_fallback_model: str = _default("gemini_fallback_model")
    gemini_api_version: str = _default("gemini_api_version")


def _thinking(model: str) -> types.ThinkingConfig:
    # Same rule as production: Gemini 2.x takes a budget (0 = off), later families a level.
    if model.startswith("gemini-2"):
        return types.ThinkingConfig(thinking_budget=0)
    return types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL)


def check(client: genai.Client, model: str) -> tuple[bool, int, str]:
    config = types.GenerateContentConfig(
        system_instruction=SYSTEM,
        temperature=0.2,
        response_mime_type="application/json",
        response_json_schema=SCHEMA,
        thinking_config=_thinking(model),
    )
    start = time.perf_counter()
    try:
        resp = client.models.generate_content(model=model, contents=SENTENCE, config=config)
    except Exception as exc:  # report the kind of failure, never the request or the key
        ms = round((time.perf_counter() - start) * 1000)
        code = getattr(exc, "code", None)
        status = getattr(exc, "status", None)
        return False, ms, f"{type(exc).__name__} code={code} status={status}"
    ms = round((time.perf_counter() - start) * 1000)
    try:
        data = json.loads(resp.text or "")
    except json.JSONDecodeError:
        return False, ms, "response is not JSON"
    if not isinstance(data, dict):
        return False, ms, "response is not a JSON object"
    if data.get("hazard") != "FLOOD":
        return False, ms, f"unexpected hazard {data.get('hazard')!r}"
    if "ludhiana" not in str(data.get("place", "")).casefold():
        return False, ms, "place not extracted"
    return True, ms, "structured JSON ok (hazard=FLOOD, place grounded)"


def main() -> int:
    try:
        settings = SmokeSettings()  # values come from env / .env
    except ValidationError:
        print("GEMINI_API_KEY is not set (environment or backend/.env).", file=sys.stderr)
        return 2
    client = genai.Client(
        api_key=settings.gemini_api_key.get_secret_value(),
        http_options=types.HttpOptions(
            timeout=TIMEOUT_MS, api_version=settings.gemini_api_version
        ),
    )
    primary_ok = False
    for role, model in (
        ("primary", settings.gemini_model),
        ("fallback", settings.gemini_fallback_model),
    ):
        ok, ms, reason = check(client, model)
        api = settings.gemini_api_version
        print(f"{model} api={api} {ms}ms {'PASS' if ok else 'FAIL'} {reason} [{role}]")
        if role == "primary":
            primary_ok = ok
    return 0 if primary_ok else 1


if __name__ == "__main__":
    sys.exit(main())

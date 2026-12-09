"""Runtime configuration, read from environment variables (and `.env` locally).

Required secrets have no defaults: a missing GEMINI_API_KEY, CARD_HMAC_KEY or
CONSOLE_ADMIN_TOKEN fails startup with a pydantic ValidationError (fail closed).
Gemini model names live only here.
"""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, ValidationInfo, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

MIN_SECRET_LEN = {"gemini_api_key": 1, "card_hmac_key": 32, "console_admin_token": 16}


class Settings(BaseSettings):
    """Application settings loaded from the environment and an optional `.env` file."""

    # hide_input_in_errors: a startup ValidationError must never print a secret.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    version: str = "1.0.0"
    # Secrets (required, no defaults).
    gemini_api_key: SecretStr
    card_hmac_key: SecretStr
    console_admin_token: SecretStr
    # Gemini Developer API (free tier).
    gemini_model: str = "gemini-3.1-flash-lite"
    gemini_fallback_model: str = "gemini-3.5-flash-lite"
    # google-genai 3.x defaults the Developer API to "v1", where these models 404 and
    # structured output (response schema) is unavailable. v1beta is required.
    gemini_api_version: str = "v1beta"
    gemini_daily_call_cap: int = Field(default=400, ge=1)
    # Abuse limits in front of the shared daily cap (counted API attempts, in memory).
    gemini_client_daily_calls: int = Field(default=80, ge=1)  # one client address, per IST day
    gemini_calls_per_minute: int = Field(default=20, ge=1)  # all clients together
    demo_fixtures: bool = False
    # Storage.
    db_path: Path = Path("/data/sarthi.db")
    repo_backend: Literal["memory", "sqlite"] = "sqlite"
    static_dir: Path = Path(__file__).resolve().parent.parent / "static"
    card_ttl_hours: int = 24
    analysis_token_ttl_s: int = 1800
    seed_demo_data: bool = True
    # Optional Android companion app (Mesh mode). Checked in app.mesh, never at startup: a bad
    # value only hides the Mesh block (one warning), it never stops the site.
    android_apk_url: str | None = None
    android_apk_sha256: str | None = None

    @field_validator("android_apk_url", "android_apk_sha256", mode="before")
    @classmethod
    def _blank_is_unset(cls, value: object) -> object:
        # An empty placeholder copied from .env.example means "not configured".
        if isinstance(value, str) and not value.strip():
            return None
        return value.strip() if isinstance(value, str) else value

    @field_validator("gemini_api_key", "card_hmac_key", "console_admin_token")
    @classmethod
    def _secret_long_enough(cls, value: SecretStr, info: ValidationInfo) -> SecretStr:
        name = info.field_name or ""
        minimum = MIN_SECRET_LEN.get(name, 1)
        if len(value.get_secret_value().strip()) < minimum:
            # Never echo the value: only the field name and the rule.
            raise ValueError(f"{name} must be at least {minimum} characters")
        return value


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide Settings, built once from the environment and cached."""
    return Settings()  # required fields come from the environment

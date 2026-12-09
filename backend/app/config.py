"""Runtime configuration, read from environment variables (and `.env` locally)."""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    version: str = "1.0.0"
    google_cloud_project: str = ""
    google_cloud_location: str = "global"
    gemini_model: str = "gemini-2.5-flash"
    # Local-dev fallback only. Production authenticates to Vertex AI through ADC.
    gemini_api_key: SecretStr | None = None
    maps_api_key: SecretStr | None = None
    analysis_hmac_key: SecretStr = SecretStr("dev-only-not-secret-change-me")
    console_token: SecretStr = SecretStr("dev-console-token")
    repo_backend: Literal["memory", "firestore"] = "memory"
    static_dir: Path = Path(__file__).resolve().parent.parent / "static"
    card_ttl_hours: int = 24
    analysis_token_ttl_s: int = 1800
    seed_demo_data: bool = True


@lru_cache
def get_settings() -> Settings:
    return Settings()

"""Liveness endpoint. Never calls Gemini."""

from fastapi import APIRouter

from app.config import get_settings

router = APIRouter()


@router.get("/healthz")
@router.get("/health")  # alias: some hosting front ends reserve paths ending in "z"
async def healthz() -> dict[str, str]:
    """Liveness: status plus the configured model, API version and app version."""
    settings = get_settings()
    return {
        "status": "ok",
        "model": settings.gemini_model,
        "api_version": settings.gemini_api_version,
        "version": settings.version,
    }

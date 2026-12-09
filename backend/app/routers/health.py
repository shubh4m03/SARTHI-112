"""Liveness endpoint. Never calls Gemini."""

from fastapi import APIRouter

from app.config import get_settings

router = APIRouter()


@router.get("/healthz")
async def healthz() -> dict[str, str]:
    settings = get_settings()
    return {"status": "ok", "model": settings.gemini_model, "version": settings.version}

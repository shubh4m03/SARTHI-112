"""Liveness endpoint. Never calls Gemini."""

from fastapi import APIRouter

from app.config import get_settings

router = APIRouter()


@router.get("/healthz")
@router.get("/health")  # Cloud Run reserves some paths ending in "z" at its front end
async def healthz() -> dict[str, str]:
    settings = get_settings()
    return {"status": "ok", "model": settings.gemini_model, "version": settings.version}

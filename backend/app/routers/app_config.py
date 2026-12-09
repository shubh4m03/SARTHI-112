"""Public client configuration. Never returns secrets."""

from fastapi import APIRouter, Response

from app.config import get_settings
from app.mesh import android_apk

router = APIRouter()


@router.get("/app-config")
async def app_config(response: Response) -> dict[str, dict[str, str] | None]:
    response.headers["Cache-Control"] = "public, max-age=300"
    return {"android_apk": android_apk(get_settings())}

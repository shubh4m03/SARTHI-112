"""Google Maps Geocoding, server-side only (the key never reaches the browser)."""

import httpx
import structlog

from app.config import get_settings
from app.schemas import GeoPoint

log = structlog.get_logger()
GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json"
BIAS_DEG = 0.25  # ~25 km box around the GPS fix


def maps_enabled() -> bool:
    key = get_settings().maps_api_key
    return key is not None and key.get_secret_value() not in ("", "unset")


async def geocode(place: str, near: GeoPoint | None) -> GeoPoint | None:
    """Geocode a spoken place, biased to the user's GPS and to India. None on any miss."""
    key = get_settings().maps_api_key
    if key is None or not maps_enabled():
        return None
    params = {"address": place, "region": "in", "key": key.get_secret_value()}
    if near is not None:
        sw = f"{near.lat - BIAS_DEG},{near.lng - BIAS_DEG}"
        ne = f"{near.lat + BIAS_DEG},{near.lng + BIAS_DEG}"
        params["bounds"] = f"{sw}|{ne}"
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            resp = await client.get(GEOCODE_URL, params=params)
        data = resp.json()
    except (httpx.HTTPError, ValueError):
        log.warning("geocode_failed")
        return None
    if data.get("status") != "OK" or not data.get("results"):
        log.info("geocode_miss", status=data.get("status"))
        return None
    loc = data["results"][0]["geometry"]["location"]
    return GeoPoint(lat=loc["lat"], lng=loc["lng"])

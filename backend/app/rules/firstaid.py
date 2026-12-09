"""First aid: a curated static library. Gemini never writes these."""

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.schemas import FirstAid, IncidentType

FILE = Path(__file__).resolve().parent.parent / "data" / "firstaid.json"
SPECIFIC = {"ROAD_CRASH", "FIRE", "FLOOD", "ELECTRICAL", "BUILDING_COLLAPSE"}


@lru_cache
def _library() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(FILE.read_text(encoding="utf-8"))
    return data


def first_aid_for(incident: IncidentType) -> FirstAid:
    """The curated first-aid card for this incident type, or the GENERAL card."""
    lib = _library()
    card_id = incident.value if incident.value in SPECIFIC else "GENERAL"
    return FirstAid(id=card_id, attribution=lib["attribution"], steps=lib["cards"][card_id])

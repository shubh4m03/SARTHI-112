"""Free-tier guards for Gemini: a short response cache and a daily call cap.

The cache keeps the last 200 validated answers for 10 minutes, so a judge pressing the same
sample twice costs one call. The cap counts every real API attempt (each model, each schema
fix-up) per IST day in the repo, and stops live calls before the free quota runs out.
Nothing here stores or logs user content: cache keys are hashes, values live in memory only.
"""

import hashlib
import json
import time
from collections import OrderedDict
from datetime import datetime, timedelta, timezone
from typing import Any

from google.genai import types

from app.config import get_settings
from app.gemini.prompts import PROMPT_VERSION
from app.repo import Repo, get_repo, now_utc

IST = timezone(timedelta(hours=5, minutes=30))  # fixed offset: no tzdata needed
CACHE_TTL_S = 600.0
CACHE_MAX = 200
SAMPLE_SWITCH_RATIO = 0.9  # from 90% of the daily cap, demo samples use recorded fixtures


def ist_day(now: datetime | None = None) -> str:
    """The quota day: the calendar date in India (UTC+05:30)."""
    return (now or now_utc()).astimezone(IST).date().isoformat()


def _part_bytes(part: Any) -> bytes:
    if isinstance(part, str):
        return b"s" + part.encode("utf-8")
    if isinstance(part, bytes):
        return b"b" + part
    if isinstance(part, types.Part):
        if part.inline_data is not None and part.inline_data.data is not None:
            mime = (part.inline_data.mime_type or "").encode()
            return b"i" + mime + b"\x00" + part.inline_data.data
        if part.text is not None:
            return b"t" + part.text.encode("utf-8")
    raise TypeError(f"uncacheable part: {type(part).__name__}")


def cache_key(
    *, model: str, system: str, schema: dict[str, Any], parts: list[Any], version: str = ""
) -> str | None:
    """sha256 over prompt version, model, system text, schema and every part's bytes.

    Each piece is length-prefixed so no two different inputs share a byte stream.
    Returns None when a part cannot be hashed: that call is simply not cached.
    """
    pieces = [
        (version or PROMPT_VERSION).encode(),
        model.encode(),
        system.encode("utf-8"),
        json.dumps(schema, sort_keys=True, separators=(",", ":")).encode(),
    ]
    try:
        pieces += [_part_bytes(p) for p in parts]
    except TypeError:
        return None
    h = hashlib.sha256()
    for piece in pieces:
        h.update(len(piece).to_bytes(8, "big"))
        h.update(piece)
    return h.hexdigest()


class ResponseCache:
    """In-memory TTL + LRU cache of raw model answers, keyed by `cache_key`."""

    def __init__(self, ttl_s: float = CACHE_TTL_S, max_entries: int = CACHE_MAX) -> None:
        self.ttl_s = ttl_s
        self.max_entries = max_entries
        self._data: OrderedDict[str, tuple[float, str]] = OrderedDict()

    def get(self, key: str) -> str | None:
        hit = self._data.get(key)
        if hit is None:
            return None
        stored_at, text = hit
        if time.monotonic() - stored_at > self.ttl_s:
            del self._data[key]
            return None
        self._data.move_to_end(key)
        return text

    def put(self, key: str, text: str) -> None:
        self._data[key] = (time.monotonic(), text)
        self._data.move_to_end(key)
        while len(self._data) > self.max_entries:
            self._data.popitem(last=False)

    def clear(self) -> None:
        self._data.clear()

    def __len__(self) -> int:
        return len(self._data)


class DailyCapReached(Exception):
    """Today's call budget is spent. Callers treat this as "AI busy" and fail closed."""


async def reserve_call(repo: Repo | None = None) -> int:
    """Count one real API attempt against today's cap, or raise DailyCapReached.

    Reads first so a full day never increments further; the increment's return value
    re-checks under concurrency (two requests racing for the last slot).
    """
    r = repo or get_repo()
    cap = get_settings().gemini_daily_call_cap
    day = ist_day()
    if await r.get_gemini_calls(day) >= cap:
        raise DailyCapReached(day)
    count = await r.incr_gemini_calls(day)
    if count > cap:
        raise DailyCapReached(day)
    return count


async def usage_ratio(repo: Repo | None = None) -> float:
    """Today's real calls as a fraction of the daily cap (1.0 = cap reached)."""
    r = repo or get_repo()
    cap = get_settings().gemini_daily_call_cap
    return await r.get_gemini_calls(ist_day()) / cap


async def prefer_fixtures(repo: Repo | None = None) -> bool:
    """Demo samples use recorded fixtures in fixture mode, or once 90% of the cap is used."""
    if get_settings().demo_fixtures:
        return True
    return await usage_ratio(repo) >= SAMPLE_SWITCH_RATIO

"""Free-tier guards for Gemini: a short response cache and a daily call cap.

The cache keeps the last 200 validated answers for 10 minutes, so a judge pressing the same
sample twice costs one call. The cap counts every real API attempt (each model, each schema
fix-up) per IST day in the repo, and stops live calls before the free quota runs out.
In front of the shared cap, two in-memory limits stop one client (or a burst) from spending
the whole day: a per-client daily allowance, keyed by a salted hash of the client address
(the address itself is never stored or logged), and an app-wide per-minute ceiling.
Nothing here stores or logs user content: cache keys are hashes, values live in memory only.
"""

import hashlib
import json
import secrets
import time
from collections import OrderedDict, deque
from contextvars import ContextVar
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
        """Create an empty cache.

        Args:
            ttl_s: Seconds an entry stays valid.
            max_entries: Entries kept before the least recently used is evicted.
        """
        self.ttl_s = ttl_s
        self.max_entries = max_entries
        self._data: OrderedDict[str, tuple[float, str]] = OrderedDict()

    def get(self, key: str) -> str | None:
        """The cached answer for `key`, or None if absent or expired (expired is dropped)."""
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
        """Store `text` under `key`, evicting the oldest entries beyond `max_entries`."""
        self._data[key] = (time.monotonic(), text)
        self._data.move_to_end(key)
        while len(self._data) > self.max_entries:
            self._data.popitem(last=False)

    def clear(self) -> None:
        """Drop every entry."""
        self._data.clear()

    def __len__(self) -> int:
        """Number of stored entries, expired ones included until read."""
        return len(self._data)


class DailyCapReached(Exception):
    """Today's call budget is spent. Callers treat this as "AI busy" and fail closed."""


class RateLimited(DailyCapReached):
    """This client's daily allowance, or the app-wide per-minute ceiling, is spent."""


_client: ContextVar[str | None] = ContextVar("gemini_client", default=None)


class Budgets:
    """Per-client daily allowance and app-wide per-minute ceiling, in process memory.

    Client keys are sha256(random per-process salt + address): never the address itself.
    """

    def __init__(self) -> None:
        """Start with a fresh random salt and empty counters."""
        self.salt = secrets.token_bytes(16)
        self.day = ""
        self.per_client: dict[str, int] = {}
        self.window: deque[float] = deque()

    def client_key(self, address: str) -> str:
        """Salted sha256 hex digest of a client address."""
        return hashlib.sha256(self.salt + address.encode("utf-8")).hexdigest()

    def take(self, client: str | None, day: str, now: float) -> None:
        """Record one attempt, or raise RateLimited. No await inside: atomic on the loop."""
        s = get_settings()
        if day != self.day:
            self.day, self.per_client = day, {}
        while self.window and now - self.window[0] >= 60.0:
            self.window.popleft()
        if len(self.window) >= s.gemini_calls_per_minute:
            raise RateLimited("minute")
        if client is not None and self.per_client.get(client, 0) >= s.gemini_client_daily_calls:
            raise RateLimited("client")
        self.window.append(now)
        if client is not None:
            self.per_client[client] = self.per_client.get(client, 0) + 1

    def reset(self) -> None:
        """Clear the day, per-client counts and the per-minute window (salt is kept)."""
        self.day = ""
        self.per_client = {}
        self.window.clear()


budgets = Budgets()


def bind_client(address: str) -> None:
    """Attribute this request's Gemini attempts to one client (hashed at once)."""
    _client.set(budgets.client_key(address))


async def reserve_call(repo: Repo | None = None) -> int:
    """Count one real API attempt against today's cap, or raise DailyCapReached.

    Reads first so a full day never increments further; the increment's return value
    re-checks under concurrency (two requests racing for the last slot). The per-client
    allowance and per-minute ceiling are checked before the shared counter moves.
    """
    r = repo or get_repo()
    cap = get_settings().gemini_daily_call_cap
    day = ist_day()
    if await r.get_gemini_calls(day) >= cap:
        raise DailyCapReached(day)
    budgets.take(_client.get(), day, time.monotonic())
    count = await r.incr_gemini_calls(day)
    if count > cap:
        raise DailyCapReached(day)
    return count


async def usage_ratio(repo: Repo | None = None) -> float:
    """Today's real calls as a fraction of the daily cap (1.0 = cap reached)."""
    r = repo or get_repo()
    cap = get_settings().gemini_daily_call_cap
    return await r.get_gemini_calls(ist_day()) / cap


def usage_persists(repo: Repo) -> bool:
    """False when the call counter lives on storage that a restart wipes (e.g. /tmp).

    Only SqliteRepo knows its file; other repos (tests, local dev) report nothing.
    """
    return bool(getattr(repo, "usage_persistent", True))


async def prefer_fixtures(repo: Repo | None = None) -> bool:
    """Demo samples use recorded fixtures in fixture mode, or once 90% of the cap is used.

    When the counter cannot survive a restart, today's real usage is unknown, so samples
    always use fixtures: a fresh 0 must not send the demo live into an exhausted quota.
    """
    r = repo or get_repo()
    if get_settings().demo_fixtures or not usage_persists(r):
        return True
    return await usage_ratio(r) >= SAMPLE_SWITCH_RATIO

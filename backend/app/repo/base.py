"""The storage interface shared by every backend, plus small time helpers."""

from datetime import UTC, date, datetime, timedelta, timezone
from typing import Protocol

from app.headlines.models import Headline, ModerationEntry
from app.schemas import AlertChain, CapMessage, StoredCard

# India Standard Time as a fixed offset (no tzdata dependency). Gemini usage days use IST.
IST = timezone(timedelta(hours=5, minutes=30))
USAGE_KEEP_DAYS = 3
PURGE_EVERY_S = 60.0
# Expired headlines stay a day (the "earlier" list); the moderation log a week.
HEADLINE_KEEP = timedelta(days=1)
MODLOG_KEEP = timedelta(days=7)
# Self-running demo sessions own a chain each. They never appear in the public registry
# (list_chains, so no real check can match them) and are purged once every message expires.
DEMO_CHAIN_PREFIX = "demo-"


def is_demo_chain(chain_id: str) -> bool:
    """True when the chain id marks an isolated self-running demo session."""
    return chain_id.startswith(DEMO_CHAIN_PREFIX)


def demo_chain_expired(chain: AlertChain, now: datetime) -> bool:
    """True for a demo-session chain whose every message has expired by `now`."""
    return is_demo_chain(chain.chain_id) and max(m.expires for m in chain.messages) <= now


class ChainNotFound(LookupError):
    """No alert chain exists with the requested id."""


class ChainConflict(RuntimeError):
    """The chain changed since the caller read it (another console action got there first)."""


class Repo(Protocol):
    """Async storage interface implemented by MemoryRepo and SqliteRepo."""

    async def list_chains(self) -> list[AlertChain]:
        """The public registry: every chain except isolated demo sessions."""
        ...

    async def get_chain(self, chain_id: str) -> AlertChain | None:
        """The chain with this id, or None."""
        ...

    async def put_chain(self, chain: AlertChain) -> None:
        """Insert or replace a chain by its id."""
        ...

    async def append_message(
        self, chain_id: str, msg: CapMessage, expected_count: int | None = None
    ) -> AlertChain:
        """Append atomically.

        With expected_count, raise ChainConflict unless the chain still
        has exactly that many messages (the caller built `msg` from that version).
        """
        ...

    async def put_card(self, card: StoredCard) -> None:
        """Insert or replace a card by its id hash."""
        ...

    async def get_card(self, id_hash: str) -> StoredCard | None:
        """The unexpired card with this id hash, or None."""
        ...

    async def chain_in_use(self, chain_id: str, now: datetime) -> bool:
        """True when an unexpired card derives its status from this chain."""
        ...

    async def count_cards_since(self, since: datetime, now: datetime) -> int:
        """Unexpired cards created at or after `since` (console overview KPI)."""
        ...

    async def incr_gemini_calls(self, day: str) -> int:
        """Add one to the Gemini call count for `day` and return the new count."""
        ...

    async def get_gemini_calls(self, day: str) -> int:
        """The Gemini call count for `day` (0 when none recorded)."""
        ...

    async def purge_expired(self, now: datetime) -> int:
        """Delete expired or stale rows and return how many were removed."""
        ...

    async def put_headline(self, headline: Headline) -> None:
        """Insert or replace a headline by its id."""
        ...

    async def get_headline(self, headline_id: str) -> Headline | None:
        """The headline with this id, or None."""
        ...

    async def list_headlines(self) -> list[Headline]:
        """Every stored headline, in insertion order."""
        ...

    async def add_headline_for_card(self, headline: Headline) -> bool:
        """Insert unless a headline already exists for the same card hash. False if it does."""
        ...

    async def append_moderation(self, entry: ModerationEntry) -> None:
        """Add an entry to the moderation log."""
        ...

    async def list_moderation(self) -> list[ModerationEntry]:
        """The moderation log, oldest first."""
        ...


def now_utc() -> datetime:
    """The current time as a timezone-aware UTC datetime."""
    return datetime.now(UTC)


def usage_cutoff_day(now: datetime) -> str:
    """Usage rows for days before this IST date are older than USAGE_KEEP_DAYS and purged."""
    today: date = now.astimezone(IST).date()
    return (today - timedelta(days=USAGE_KEEP_DAYS)).isoformat()


def iso_utc(moment: datetime) -> str:
    """Fixed-width ISO-8601 UTC string, so text comparison matches time order."""
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ")

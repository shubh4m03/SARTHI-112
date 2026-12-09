"""In-process storage for tests and local development. Lost on restart."""

import asyncio
import time
from datetime import datetime

from app.headlines.models import Headline, ModerationEntry
from app.repo.base import (
    HEADLINE_KEEP,
    MODLOG_KEEP,
    PURGE_EVERY_S,
    ChainConflict,
    ChainNotFound,
    demo_chain_expired,
    is_demo_chain,
    now_utc,
    usage_cutoff_day,
)
from app.schemas import AlertChain, CapMessage, StoredCard


class MemoryRepo:
    """Dict-backed Repo kept in process memory; writes that must be atomic hold an asyncio lock."""

    def __init__(self) -> None:
        """Start with empty stores."""
        self._chains: dict[str, AlertChain] = {}
        self._cards: dict[str, StoredCard] = {}
        self._usage: dict[str, int] = {}
        self._headlines: dict[str, Headline] = {}
        self._modlog: list[ModerationEntry] = []
        self._lock = asyncio.Lock()
        self._last_purge = time.monotonic()

    async def list_chains(self) -> list[AlertChain]:
        """Every chain except demo sessions, in insertion order."""
        return [c for c in self._chains.values() if not is_demo_chain(c.chain_id)]

    async def get_chain(self, chain_id: str) -> AlertChain | None:
        """The chain with this id, or None."""
        return self._chains.get(chain_id)

    async def put_chain(self, chain: AlertChain) -> None:
        """Insert or replace a chain by its id."""
        self._chains[chain.chain_id] = chain

    async def append_message(
        self, chain_id: str, msg: CapMessage, expected_count: int | None = None
    ) -> AlertChain:
        """Append `msg` under the lock; see Repo.append_message."""
        async with self._lock:
            chain = self._chains.get(chain_id)
            if chain is None:
                raise ChainNotFound(chain_id)
            if expected_count is not None and len(chain.messages) != expected_count:
                raise ChainConflict(chain_id)
            updated = chain.model_copy(update={"messages": [*chain.messages, msg]})
            self._chains[chain_id] = updated
            return updated

    async def put_card(self, card: StoredCard) -> None:
        """Store a card, purging expired rows at most once per PURGE_EVERY_S."""
        self._cards[card.id_hash] = card
        if time.monotonic() - self._last_purge >= PURGE_EVERY_S:
            await self.purge_expired(now_utc())

    async def get_card(self, id_hash: str) -> StoredCard | None:
        """The card with this id hash, or None when missing or expired."""
        card = self._cards.get(id_hash)
        if card is None or card.expire_at <= now_utc():
            return None
        return card

    async def chain_in_use(self, chain_id: str, now: datetime) -> bool:
        """True when an unexpired card was checked against this chain."""
        return any(
            c.expire_at > now and c.check is not None and c.check.chain_id == chain_id
            for c in self._cards.values()
        )

    async def count_cards_since(self, since: datetime, now: datetime) -> int:
        """Count unexpired cards created at or after `since`."""
        return sum(1 for c in self._cards.values() if c.expire_at > now and c.created_at >= since)

    async def incr_gemini_calls(self, day: str) -> int:
        """Add one to the call count for `day` and return the new count."""
        async with self._lock:
            self._usage[day] = self._usage.get(day, 0) + 1
            return self._usage[day]

    async def get_gemini_calls(self, day: str) -> int:
        """The call count for `day` (0 when none recorded)."""
        return self._usage.get(day, 0)

    async def purge_expired(self, now: datetime) -> int:
        """Drop expired cards and demo chains, old usage days, stale headlines and log entries."""
        self._last_purge = time.monotonic()
        expired = [k for k, c in self._cards.items() if c.expire_at <= now]
        for key in expired:
            del self._cards[key]
        demos = [k for k, c in self._chains.items() if demo_chain_expired(c, now)]
        for key in demos:
            del self._chains[key]
        cutoff = usage_cutoff_day(now)
        old_days = [d for d in self._usage if d < cutoff]
        for day in old_days:
            del self._usage[day]
        stale = [k for k, h in self._headlines.items() if h.expires_at <= now - HEADLINE_KEEP]
        for key in stale:
            del self._headlines[key]
        kept = [e for e in self._modlog if e.at > now - MODLOG_KEEP]
        dropped = len(self._modlog) - len(kept)
        self._modlog = kept
        return len(expired) + len(demos) + len(old_days) + len(stale) + dropped

    async def put_headline(self, headline: Headline) -> None:
        """Insert or replace a headline by its id."""
        self._headlines[headline.id] = headline

    async def get_headline(self, headline_id: str) -> Headline | None:
        """The headline with this id, or None."""
        return self._headlines.get(headline_id)

    async def list_headlines(self) -> list[Headline]:
        """Every stored headline, in insertion order."""
        return list(self._headlines.values())

    async def add_headline_for_card(self, headline: Headline) -> bool:
        """Insert unless a headline already links the same card hash; False if one does."""
        async with self._lock:
            if any(
                h.linked_card_hash == headline.linked_card_hash for h in self._headlines.values()
            ):
                return False
            self._headlines[headline.id] = headline
            return True

    async def append_moderation(self, entry: ModerationEntry) -> None:
        """Add an entry to the moderation log."""
        self._modlog.append(entry)

    async def list_moderation(self) -> list[ModerationEntry]:
        """A copy of the moderation log, oldest first."""
        return list(self._modlog)

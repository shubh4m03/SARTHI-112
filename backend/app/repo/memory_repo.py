"""In-process storage for tests and local development. Lost on restart."""

import asyncio
import time
from datetime import datetime

from app.repo.base import PURGE_EVERY_S, ChainConflict, ChainNotFound, now_utc, usage_cutoff_day
from app.schemas import AlertChain, CapMessage, StoredCard


class MemoryRepo:
    def __init__(self) -> None:
        self._chains: dict[str, AlertChain] = {}
        self._cards: dict[str, StoredCard] = {}
        self._usage: dict[str, int] = {}
        self._lock = asyncio.Lock()
        self._last_purge = time.monotonic()

    async def list_chains(self) -> list[AlertChain]:
        return list(self._chains.values())

    async def get_chain(self, chain_id: str) -> AlertChain | None:
        return self._chains.get(chain_id)

    async def put_chain(self, chain: AlertChain) -> None:
        self._chains[chain.chain_id] = chain

    async def append_message(
        self, chain_id: str, msg: CapMessage, expected_count: int | None = None
    ) -> AlertChain:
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
        self._cards[card.id_hash] = card
        if time.monotonic() - self._last_purge >= PURGE_EVERY_S:
            await self.purge_expired(now_utc())

    async def get_card(self, id_hash: str) -> StoredCard | None:
        card = self._cards.get(id_hash)
        if card is None or card.expire_at <= now_utc():
            return None
        return card

    async def chain_in_use(self, chain_id: str, now: datetime) -> bool:
        return any(
            c.expire_at > now and c.check is not None and c.check.chain_id == chain_id
            for c in self._cards.values()
        )

    async def incr_gemini_calls(self, day: str) -> int:
        async with self._lock:
            self._usage[day] = self._usage.get(day, 0) + 1
            return self._usage[day]

    async def get_gemini_calls(self, day: str) -> int:
        return self._usage.get(day, 0)

    async def purge_expired(self, now: datetime) -> int:
        self._last_purge = time.monotonic()
        expired = [k for k, c in self._cards.items() if c.expire_at <= now]
        for key in expired:
            del self._cards[key]
        cutoff = usage_cutoff_day(now)
        old_days = [d for d in self._usage if d < cutoff]
        for day in old_days:
            del self._usage[day]
        return len(expired) + len(old_days)

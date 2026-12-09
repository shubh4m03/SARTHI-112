"""Storage behind one small interface: in-memory (tests, local dev) or Firestore (Cloud Run).

Stored: alert chains (the registry) and cards. Cards are keyed by the SHA-256 of their share id,
so a database read never reveals a working link. Firestore TTL deletes cards after `expireAt`.
"""

import asyncio
from datetime import datetime
from typing import Any, Protocol

from app.schemas import AlertChain, CapMessage, StoredCard


class ChainNotFound(LookupError):
    pass


class Repo(Protocol):
    async def list_chains(self) -> list[AlertChain]: ...
    async def get_chain(self, chain_id: str) -> AlertChain | None: ...
    async def put_chain(self, chain: AlertChain) -> None: ...
    async def append_message(self, chain_id: str, msg: CapMessage) -> AlertChain: ...
    async def put_card(self, card: StoredCard) -> None: ...
    async def get_card(self, id_hash: str) -> StoredCard | None: ...


class MemoryRepo:
    def __init__(self) -> None:
        self._chains: dict[str, AlertChain] = {}
        self._cards: dict[str, StoredCard] = {}
        self._lock = asyncio.Lock()

    async def list_chains(self) -> list[AlertChain]:
        return list(self._chains.values())

    async def get_chain(self, chain_id: str) -> AlertChain | None:
        return self._chains.get(chain_id)

    async def put_chain(self, chain: AlertChain) -> None:
        self._chains[chain.chain_id] = chain

    async def append_message(self, chain_id: str, msg: CapMessage) -> AlertChain:
        async with self._lock:
            chain = self._chains.get(chain_id)
            if chain is None:
                raise ChainNotFound(chain_id)
            updated = chain.model_copy(update={"messages": [*chain.messages, msg]})
            self._chains[chain_id] = updated
            return updated

    async def put_card(self, card: StoredCard) -> None:
        self._cards[card.id_hash] = card

    async def get_card(self, id_hash: str) -> StoredCard | None:
        return self._cards.get(id_hash)


class FirestoreRepo:  # pragma: no cover - thin adapter, exercised in the deployed service
    def __init__(self, project: str) -> None:
        from google.cloud import firestore

        self._fs = firestore
        self._db = firestore.AsyncClient(project=project or None)

    async def list_chains(self) -> list[AlertChain]:
        docs = self._db.collection("chains").stream()
        return [AlertChain.model_validate((d.to_dict() or {})["chain"]) async for d in docs]

    async def get_chain(self, chain_id: str) -> AlertChain | None:
        snap = await self._db.collection("chains").document(chain_id).get()
        return AlertChain.model_validate((snap.to_dict() or {})["chain"]) if snap.exists else None

    async def put_chain(self, chain: AlertChain) -> None:
        await (
            self._db.collection("chains")
            .document(chain.chain_id)
            .set({"chain": chain.model_dump(mode="json")})
        )

    async def append_message(self, chain_id: str, msg: CapMessage) -> AlertChain:
        ref = self._db.collection("chains").document(chain_id)
        transaction = self._db.transaction()

        @self._fs.async_transactional
        async def _append(tx: Any) -> AlertChain:
            snap = await ref.get(transaction=tx)
            if not snap.exists:
                raise ChainNotFound(chain_id)
            chain = AlertChain.model_validate((snap.to_dict() or {})["chain"])
            updated = chain.model_copy(update={"messages": [*chain.messages, msg]})
            tx.set(ref, {"chain": updated.model_dump(mode="json")})
            return updated

        result: AlertChain = await _append(transaction)
        return result

    async def put_card(self, card: StoredCard) -> None:
        await (
            self._db.collection("cards")
            .document(card.id_hash)
            .set({"card": card.model_dump(mode="json"), "expireAt": card.expire_at})
        )

    async def get_card(self, id_hash: str) -> StoredCard | None:
        snap = await self._db.collection("cards").document(id_hash).get()
        return StoredCard.model_validate((snap.to_dict() or {})["card"]) if snap.exists else None


_repo: Repo | None = None


def get_repo() -> Repo:
    """FastAPI dependency. One repo per process."""
    global _repo
    if _repo is None:
        from app.config import get_settings

        settings = get_settings()
        _repo = (
            FirestoreRepo(settings.google_cloud_project)
            if settings.repo_backend == "firestore"
            else MemoryRepo()
        )
    return _repo


def set_repo(repo: Repo | None) -> None:
    global _repo
    _repo = repo


def now_utc() -> datetime:
    from datetime import UTC

    return datetime.now(UTC)

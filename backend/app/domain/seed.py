"""Demo registry seed. Clearly labelled as a sample, never presented as live official data."""

import json
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from app.domain.registry import derive_status
from app.domain.simulated import simulated
from app.repo import Repo
from app.schemas import AlertChain, CapMessage, ChainState

SEED_FILE = Path(__file__).resolve().parent.parent / "data" / "registry_seed.json"


def _message(raw: dict[str, Any], now: datetime) -> CapMessage:
    data = dict(raw)
    for key in ("sent", "effective", "expires"):
        data[key] = now + timedelta(hours=float(data.pop(f"{key}_h")))
    for key in ("headline", "instruction"):
        if data.get(key):
            data[key] = simulated(data[key])
    return CapMessage.model_validate(data)


def load_seed(now: datetime) -> list[AlertChain]:
    """Load the demo chains from the seed file, with relative times anchored at `now`."""
    raw = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    return [
        AlertChain(
            chain_id=c["chain_id"],
            messages=[_message(m, now) for m in c["messages"]],
            demo_sample=True,
        )
        for c in raw["chains"]
    ]


def _is_expired_demo(chain: AlertChain, now: datetime) -> bool:
    status = derive_status(chain, now)
    return chain.demo_sample and status is not None and status.state is ChainState.EXPIRED


def _seed_only(current: AlertChain, seed: AlertChain) -> bool:
    """True when every message is a seed message (no console UPDATE or CANCEL)."""
    seeded = {m.identifier for m in seed.messages}
    return all(m.identifier in seeded for m in current.messages)


async def _may_reseed(repo: Repo, current: AlertChain, seed: AlertChain, now: datetime) -> bool:
    """An EXPIRED demo chain is refreshed only when nothing depends on its history.

    No console-issued message would be lost, and no unexpired card derives its status from it
    (that card would flip from EXPIRED back to ACTIVE with no authority message).
    """
    return (
        _is_expired_demo(current, now)
        and _seed_only(current, seed)
        and not await repo.chain_in_use(current.chain_id, now)
    )


async def seed_registry(repo: Repo, now: datetime, *, force: bool = False) -> int:
    """Write the demo chains, with relative times anchored at `now`. Returns chains written.

    Idempotent without `force` (safe on every start with a persistent database): a missing
    demo chain is inserted, a demo chain that has EXPIRED is replaced by a fresh seed only when
    it has no console messages and no unexpired card uses it, and every other existing chain
    (e.g. one the console updated or cancelled) is left alone.
    With `force` (console reset) every demo chain is overwritten.
    """
    existing = {c.chain_id: c for c in await repo.list_chains()}
    written = 0
    for chain in load_seed(now):
        current = existing.get(chain.chain_id)
        if force or current is None or await _may_reseed(repo, current, chain, now):
            await repo.put_chain(chain)
            written += 1
    return written

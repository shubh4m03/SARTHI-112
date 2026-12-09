"""Demo registry seed. Clearly labelled as a sample, never presented as live official data."""

import json
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from app.repo import Repo
from app.schemas import AlertChain, CapMessage

SEED_FILE = Path(__file__).resolve().parent.parent / "data" / "registry_seed.json"


def _message(raw: dict[str, Any], now: datetime) -> CapMessage:
    data = dict(raw)
    for key in ("sent", "effective", "expires"):
        data[key] = now + timedelta(hours=float(data.pop(f"{key}_h")))
    return CapMessage.model_validate(data)


def load_seed(now: datetime) -> list[AlertChain]:
    raw = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    return [
        AlertChain(
            chain_id=c["chain_id"],
            messages=[_message(m, now) for m in c["messages"]],
            demo_sample=True,
        )
        for c in raw["chains"]
    ]


async def seed_registry(repo: Repo, now: datetime, *, force: bool = False) -> int:
    """Write the demo chains. Without `force`, only when the registry is empty."""
    if not force and await repo.list_chains():
        return 0
    chains = load_seed(now)
    for chain in chains:
        await repo.put_chain(chain)
    return len(chains)

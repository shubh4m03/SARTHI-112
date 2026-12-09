"""Every seeded demo item visibly starts with "SIMULATED: " so nothing can pass as a real notice."""

from datetime import UTC, datetime

import pytest

from app.domain.seed import load_seed
from app.domain.simulated import PREFIX, is_simulated, simulated
from app.headlines.seed import seed_rows
from app.services.demo import demo_chain

NOW = datetime(2026, 1, 1, tzinfo=UTC)


def test_every_seed_chain_message_is_labelled() -> None:
    chains = load_seed(NOW)
    assert chains
    ids = {c.chain_id for c in chains}
    assert {"pb-flood-ludhiana", "zone-b-testing-camp", "pb-rain-jalandhar", "dl-heatwave"} <= ids
    for chain in chains:
        for msg in chain.messages:
            if msg.headline:
                assert msg.headline.startswith("SIMULATED: "), (chain.chain_id, msg.headline)
            if msg.instruction:
                assert msg.instruction.startswith("SIMULATED: "), (chain.chain_id, msg.instruction)


def test_flood_headline_text() -> None:
    flood = next(c for c in load_seed(NOW) if c.chain_id == "pb-flood-ludhiana")
    assert flood.messages[0].headline == "SIMULATED: Flood warning: Sutlej rising near Ludhiana"


def test_every_seed_headline_title_is_labelled() -> None:
    rows = seed_rows(NOW)
    assert len(rows) == 4
    for row in rows:
        assert row.title.startswith("SIMULATED: "), row.title
        assert not row.title.startswith("SIMULATED: SIMULATED")


def test_demo_chain_messages_are_labelled() -> None:
    for msg in demo_chain("demo-x", NOW).messages:
        assert msg.headline is not None and msg.headline.startswith(PREFIX)
        assert msg.instruction is not None and msg.instruction.startswith(PREFIX)


@pytest.mark.parametrize(
    "text",
    [
        "Flood warning",
        "SIMULATED: Flood warning",
        "simulated:Flood warning",
        "  SIMULATED :  Flood warning",
    ],
)
def test_simulated_is_idempotent(text: str) -> None:
    once = simulated(text)
    assert once == "SIMULATED: Flood warning"
    assert simulated(once) == once
    assert is_simulated(once)


def test_simulated_keeps_words_that_merely_start_alike() -> None:
    assert simulated("Simulated drill today") == "SIMULATED: Simulated drill today"
    assert not is_simulated("Flood warning")

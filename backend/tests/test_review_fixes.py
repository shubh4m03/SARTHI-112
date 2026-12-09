"""Regression tests for the zero-cost review findings (quota abuse, demo fallbacks, storage
races, location honesty, stored-data minimisation)."""

import asyncio
from datetime import timedelta

import httpx
import pytest

from app.config import get_settings
from app.domain.seed import load_seed, seed_registry
from app.gemini import guard, structured
from app.gemini.client import _is_retryable, set_llm
from app.repo import ChainConflict, MemoryRepo, SqliteRepo, now_utc, set_repo
from app.schemas import CheckSnapshot, ClaimExtraction, MsgType, StoredCard
from tests.conftest import CONSOLE, chain, msg
from tests.fakes import FakeLLM, api_error, claim
from tests.test_gemini_guard import FLOOD_MSG, post, used

PRIMARY = get_settings().gemini_model
FALLBACK = get_settings().gemini_fallback_model
BUSY = [api_error(429, "RESOURCE_EXHAUSTED"), api_error(503)]


@pytest.fixture
def llm():
    fake = FakeLLM(extract_claims=[claim()])
    set_llm(fake)
    yield fake
    set_llm(None)


# ---------------------------------------------------------------- per-client / per-minute budgets


def test_one_client_cannot_spend_the_whole_cap(client, llm, repo, monkeypatch):
    monkeypatch.setattr(get_settings(), "gemini_client_daily_calls", 3)
    for i in range(3):
        card = post(client, f"{FLOOD_MSG} {i}").json()["card"]
        assert card["ai"]["source"] == "live"
    blocked = post(client, f"{FLOOD_MSG} again").json()["card"]
    assert blocked["ai"]["busy"] is True
    assert blocked["verdict"] == "CANNOT_CHECK"
    assert used(repo) == 3  # the shared counter never moved for the refused attempt
    # Another client address still has its own allowance.
    other = client.post(
        "/api/check", json={"text": f"{FLOOD_MSG} other"}, headers={"X-Forwarded-For": "10.0.0.9"}
    )
    assert other.json()["card"]["ai"]["source"] == "live"


def test_global_per_minute_ceiling(client, llm, repo, monkeypatch):
    monkeypatch.setattr(get_settings(), "gemini_calls_per_minute", 2)
    for i in range(2):
        hdr = {"X-Forwarded-For": f"10.0.0.{i}"}
        r = client.post("/api/check", json={"text": f"{FLOOD_MSG} {i}"}, headers=hdr)
        assert r.json()["card"]["ai"]["source"] == "live"
    r = client.post(
        "/api/check", json={"text": f"{FLOOD_MSG} 3"}, headers={"X-Forwarded-For": "10.0.0.7"}
    )
    assert r.json()["card"]["ai"]["busy"] is True


def test_budget_window_and_day_roll_over(monkeypatch):
    monkeypatch.setattr(get_settings(), "gemini_calls_per_minute", 1)
    monkeypatch.setattr(get_settings(), "gemini_client_daily_calls", 1)
    b = guard.Budgets()
    key = b.client_key("1.2.3.4")
    assert "1.2.3.4" not in key  # hashed, never the address itself
    b.take(key, "2026-12-09", 0.0)
    with pytest.raises(guard.RateLimited):
        b.take(None, "2026-12-09", 30.0)  # per-minute ceiling
    with pytest.raises(guard.RateLimited):
        b.take(key, "2026-12-09", 61.0)  # per-client daily allowance
    b.take(key, "2026-12-10", 200.0)  # a new IST day resets the allowance


# ---------------------------------------------------------------- demo samples when AI is busy


def test_check_sample_serves_fixture_when_live_call_is_busy(client, llm, repo):
    llm.scripts["extract_claims"] = BUSY
    card = post(client, "ignored", sample_id="check-flood").json()["card"]
    assert card["ai"]["source"] == "sample" and card["ai"]["busy"] is False
    assert card["verdict"] == "OFFICIAL_ACTIVE"
    assert [c["model"] for c in llm.calls] == [PRIMARY, FALLBACK]  # live was tried first


def test_non_sample_busy_still_fails_closed(client, llm, repo):
    llm.scripts["extract_claims"] = BUSY
    card = post(client).json()["card"]
    assert card["ai"]["busy"] is True and card["verdict"] == "CANNOT_CHECK"


def test_witness_sample_serves_fixture_when_live_call_is_busy(client, repo):
    fake = FakeLLM(extract_incident=BUSY)
    set_llm(fake)
    try:
        r = client.post("/api/witness/analyze", data={"sample_id": "witness-1"})
    finally:
        set_llm(None)
    card = r.json()["card"]
    assert card["ai"]["source"] == "sample"
    assert "analysis_failed" not in card["warnings"]


# ---------------------------------------------------------------- ephemeral usage counter


def test_sqlite_in_temp_dir_is_not_persistent(tmp_path):
    r = SqliteRepo(tmp_path / "sarthi.db")
    try:
        assert r.usage_persistent is False
        assert guard.usage_persists(r) is False
        assert asyncio.run(guard.prefer_fixtures(r)) is True  # usage unknown: samples use fixtures
    finally:
        r.close()


def test_memory_and_persistent_paths_keep_counter_rule(repo):
    assert guard.usage_persists(repo) is True
    assert asyncio.run(guard.prefer_fixtures(repo)) is False


# ---------------------------------------------------------------- transport errors and deadline


@pytest.mark.parametrize(
    "exc",
    [
        httpx.ConnectError("dns"),
        httpx.ReadTimeout("slow"),
        httpx.RemoteProtocolError("reset"),
        ConnectionResetError(),
    ],
)
def test_transport_failures_fall_back_and_report_busy(client, llm, repo, exc):
    assert _is_retryable(exc)
    llm.scripts["extract_claims"] = [exc, claim()]
    card = post(client).json()["card"]
    assert card["ai"]["model"] == FALLBACK
    llm.calls.clear()
    llm.scripts["extract_claims"] = [exc]
    card = post(client, FLOOD_MSG + " x").json()["card"]
    assert card["ai"]["busy"] is True


def test_structured_step_has_an_overall_deadline(monkeypatch):
    class Slow:
        async def generate_json(self, **_: object) -> object:
            await asyncio.sleep(5)
            raise AssertionError("not reached")

    monkeypatch.setattr(structured, "DEADLINE_S", 0.05)
    out = asyncio.run(
        structured.structured(Slow(), task="t", system="s", parts=["x"], model=ClaimExtraction)  # type: ignore[arg-type]
    )
    assert out.value is None and out.ai.busy is True
    assert structured.DEADLINE_S < 45  # stays below the browser's analyze timeout


# ---------------------------------------------------------------- console race


@pytest.fixture(params=["memory", "sqlite"])
def any_repo(request, tmp_path):
    r = MemoryRepo() if request.param == "memory" else SqliteRepo(tmp_path / "db" / "s.db")
    yield r
    if isinstance(r, SqliteRepo):
        r.close()


def test_append_with_stale_count_conflicts(any_repo):
    async def go():
        await any_repo.put_chain(chain(msg("a1")))
        await any_repo.append_message("c1", msg("a1-v2", MsgType.UPDATE), expected_count=1)
        with pytest.raises(ChainConflict):
            await any_repo.append_message("c1", msg("a1-v2", MsgType.CANCEL), expected_count=1)
        return await any_repo.get_chain("c1")

    got = asyncio.run(go())
    assert [m.identifier for m in got.messages] == ["a1", "a1-v2"]


def test_concurrent_console_actions_on_sqlite_never_duplicate(tmp_path, monkeypatch):
    from app.main import create_app

    r = SqliteRepo(tmp_path / "db" / "s.db")
    set_repo(r)
    monkeypatch.setattr(get_settings(), "seed_demo_data", True)

    async def go():
        transport = httpx.ASGITransport(app=create_app())
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            await seed_registry(r, now_utc(), force=True)
            url = "/api/console/chains/pb-flood-ludhiana"
            return await asyncio.gather(
                c.post(f"{url}/update", json={"headline": "A update"}, headers=CONSOLE),
                c.post(f"{url}/cancel", json={"note": "Stand down"}, headers=CONSOLE),
            )

    try:
        responses = asyncio.run(go())
        ids = [m.identifier for m in asyncio.run(r.get_chain("pb-flood-ludhiana")).messages]
    finally:
        set_repo(None)
        r.close()
    codes = sorted(x.status_code for x in responses)
    assert codes in ([200, 200], [200, 409])
    assert len(ids) == len(set(ids))  # no duplicate identifier ever lands


# ---------------------------------------------------------------- re-seeding expired demo chains


def _card_on(chain_id: str) -> StoredCard:
    now = now_utc()
    return StoredCard(
        id_hash="h-" + chain_id,
        kind="check",
        created_at=now,
        expire_at=now + timedelta(hours=24),
        check=CheckSnapshot(claim_fields=[], chain_id=chain_id, fail_closed=False),
    )


def test_expired_demo_chain_with_live_card_is_not_reseeded(any_repo):
    old = now_utc() - timedelta(days=3)

    async def go():
        await seed_registry(any_repo, old)
        before = await any_repo.get_chain("pb-flood-ludhiana")
        await any_repo.put_card(_card_on("pb-flood-ludhiana"))
        await seed_registry(any_repo, now_utc())
        return before, await any_repo.get_chain("pb-flood-ludhiana")

    before, after = asyncio.run(go())
    assert after == before  # the shared card keeps saying EXPIRED


def test_expired_demo_chain_with_console_message_is_not_reseeded():
    repo = MemoryRepo()
    old = now_utc() - timedelta(days=3)

    async def go():
        await seed_registry(repo, old)
        seed = next(c for c in load_seed(old) if c.chain_id == "pb-flood-ludhiana")
        upd = seed.messages[-1].model_copy(update={"identifier": "console-v9"})
        await repo.append_message("pb-flood-ludhiana", upd)
        await seed_registry(repo, now_utc())
        return await repo.get_chain("pb-flood-ludhiana")

    got = asyncio.run(go())
    assert got.messages[-1].identifier == "console-v9"


def test_unused_expired_demo_chain_is_still_refreshed():
    repo = MemoryRepo()
    old = now_utc() - timedelta(days=3)

    async def go():
        await seed_registry(repo, old)
        before = await repo.get_chain("pb-flood-ludhiana")
        await seed_registry(repo, now_utc())
        return before, await repo.get_chain("pb-flood-ludhiana")

    before, after = asyncio.run(go())
    assert after != before


# ---------------------------------------------------------------- stored check card minimisation


def test_check_card_stores_no_ungrounded_quote_and_coarse_gps(client, llm, repo):
    llm.scripts["extract_claims"] = [claim(place="Ludhiana", place_q="Ludhiana district HQ")]
    client.post("/api/check", json={"text": FLOOD_MSG, "lat": 30.901234, "lng": 75.857321})
    stored = next(iter(repo._cards.values()))
    assert stored.check is not None
    for f in stored.check.claim_fields:
        if f.evidence.get("grounded") is False:
            assert f.evidence.get("quote") is None
        if f.field == "your_location":
            assert f.claim == "30.901, 75.857"

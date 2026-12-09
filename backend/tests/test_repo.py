"""Storage parity: MemoryRepo and SqliteRepo run the same suite."""

import asyncio
import sqlite3
import tempfile
from collections.abc import AsyncIterator
from datetime import timedelta

import pytest

from app.repo import ChainNotFound, MemoryRepo, SqliteRepo, build_repo, now_utc
from app.repo.base import iso_utc
from app.schemas import CheckSnapshot, MsgType, StoredCard
from tests.conftest import chain, msg


@pytest.fixture(params=["memory", "sqlite"])
async def repo_impl(request, tmp_path) -> AsyncIterator[MemoryRepo | SqliteRepo]:
    if request.param == "memory":
        yield MemoryRepo()
    else:
        r = SqliteRepo(tmp_path / "data" / "sarthi.db")
        yield r
        r.close()


def card(id_hash: str = "h1", *, hours: float = 24) -> StoredCard:
    now = now_utc()
    return StoredCard(
        id_hash=id_hash,
        kind="check",
        created_at=now,
        expire_at=now + timedelta(hours=hours),
        check=CheckSnapshot(claim_fields=[], chain_id="c1", fail_closed=False, match_reasons=[]),
    )


async def test_chains_crud_and_order(repo_impl):
    assert await repo_impl.list_chains() == []
    assert await repo_impl.get_chain("c1") is None
    a, b = chain(msg("a1"), chain_id="c1"), chain(msg("b1"), chain_id="c2")
    await repo_impl.put_chain(a)
    await repo_impl.put_chain(b)
    assert await repo_impl.get_chain("c1") == a
    # Overwrite keeps the original list position.
    a2 = chain(msg("a1", headline="Changed"), chain_id="c1")
    await repo_impl.put_chain(a2)
    assert [c.chain_id for c in await repo_impl.list_chains()] == ["c1", "c2"]
    assert (await repo_impl.get_chain("c1")) == a2


async def test_append_message_and_unknown_chain(repo_impl):
    await repo_impl.put_chain(chain(msg("a1")))
    update = msg("a2", MsgType.UPDATE, sent_h=-1, references="Test SDMA,a1,x")
    updated = await repo_impl.append_message("c1", update)
    assert [m.identifier for m in updated.messages] == ["a1", "a2"]
    assert await repo_impl.get_chain("c1") == updated
    with pytest.raises(ChainNotFound):
        await repo_impl.append_message("nope", update)
    assert await repo_impl.get_chain("nope") is None


async def test_concurrent_appends_lose_nothing(repo_impl):
    await repo_impl.put_chain(chain(msg("a1")))
    await asyncio.gather(
        *(
            repo_impl.append_message("c1", msg(f"u{i}", MsgType.UPDATE, sent_h=-1))
            for i in range(10)
        )
    )
    stored = await repo_impl.get_chain("c1")
    assert len(stored.messages) == 11


async def test_cards_put_get_and_expired_not_returned(repo_impl):
    fresh, old = card("fresh"), card("old", hours=-1)
    await repo_impl.put_card(fresh)
    await repo_impl.put_card(old)
    assert await repo_impl.get_card("fresh") == fresh
    assert await repo_impl.get_card("old") is None
    assert await repo_impl.get_card("missing") is None


async def test_purge_removes_expired_keeps_fresh(repo_impl):
    await repo_impl.put_card(card("fresh"))
    await repo_impl.put_card(card("old", hours=-1))
    now = now_utc()
    today = now.date()
    old_day = (today - timedelta(days=10)).isoformat()
    recent_day = (today - timedelta(days=1)).isoformat()
    await repo_impl.incr_gemini_calls(old_day)
    await repo_impl.incr_gemini_calls(recent_day)
    assert await repo_impl.purge_expired(now) == 2
    assert await repo_impl.get_card("fresh") is not None
    assert await repo_impl.get_gemini_calls(old_day) == 0
    assert await repo_impl.get_gemini_calls(recent_day) == 1
    assert await repo_impl.purge_expired(now) == 0


def stored_card_count(r) -> int:
    if isinstance(r, MemoryRepo):
        return len(r._cards)
    return r._conn.execute("SELECT count(*) FROM cards").fetchone()[0]


async def test_put_card_purges_at_most_once_a_minute(repo_impl):
    await repo_impl.put_card(card("old", hours=-1))
    await repo_impl.put_card(card("old2", hours=-1))
    # Within a minute of the last purge (construction counts): writes do not purge.
    assert stored_card_count(repo_impl) == 2
    repo_impl._last_purge -= 120  # pretend the last purge was two minutes ago
    await repo_impl.put_card(card("fresh"))
    assert stored_card_count(repo_impl) == 1
    assert await repo_impl.get_card("fresh") is not None


async def test_gemini_call_counter(repo_impl):
    assert await repo_impl.get_gemini_calls("2026-12-09") == 0
    assert await repo_impl.incr_gemini_calls("2026-12-09") == 1
    assert await repo_impl.incr_gemini_calls("2026-12-09") == 2
    assert await repo_impl.incr_gemini_calls("2026-12-10") == 1
    assert await repo_impl.get_gemini_calls("2026-12-09") == 2
    counts = await asyncio.gather(*(repo_impl.incr_gemini_calls("d") for _ in range(20)))
    assert sorted(counts) == list(range(1, 21))


# ---------------------------------------------------------------- sqlite only


async def test_sqlite_persists_across_reopen(tmp_path):
    path = tmp_path / "sarthi.db"
    r1 = SqliteRepo(path)
    await r1.put_chain(chain(msg("a1")))
    await r1.append_message("c1", msg("a2", MsgType.UPDATE, sent_h=-1))
    await r1.put_card(card("fresh"))
    await r1.incr_gemini_calls("2026-12-09")
    r1.close()
    r2 = SqliteRepo(path)
    try:
        stored = await r2.get_chain("c1")
        assert [m.identifier for m in stored.messages] == ["a1", "a2"]
        assert await r2.get_card("fresh") is not None
        assert await r2.get_gemini_calls("2026-12-09") == 1
    finally:
        r2.close()


def test_sqlite_pragmas_and_schema(tmp_path):
    r = SqliteRepo(tmp_path / "sarthi.db")
    try:
        conn = r._conn
        assert conn.execute("PRAGMA journal_mode").fetchone()[0].lower() == "wal"
        assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        assert conn.execute("PRAGMA busy_timeout").fetchone()[0] == 5000
        assert conn.execute("PRAGMA synchronous").fetchone()[0] == 1  # NORMAL
        tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master")}
        assert {"chains", "cards", "gemini_usage", "idx_cards_expires_at"} <= tables
    finally:
        r.close()


async def test_sqlite_unwritable_path_falls_back_to_temp(tmp_path, monkeypatch):
    blocker = tmp_path / "not-a-dir"
    blocker.write_text("x")
    fallback_dir = tmp_path / "tmp"
    fallback_dir.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(fallback_dir))
    r = SqliteRepo(blocker / "sub" / "sarthi.db")
    try:
        assert r.path == fallback_dir / "sarthi.db"
        await r.put_chain(chain(msg("a1")))
        assert await r.get_chain("c1") is not None
    finally:
        r.close()
    assert (fallback_dir / "sarthi.db").exists()


def test_iso_utc_sorts_like_time():
    now = now_utc()
    later = now + timedelta(microseconds=1)
    much_later = now + timedelta(days=400)
    assert iso_utc(now) < iso_utc(later) < iso_utc(much_later)
    assert iso_utc(now).endswith("Z") and len(iso_utc(now)) == len(iso_utc(much_later))


def test_sqlite_queries_are_parameterized(tmp_path):
    """A hostile id is data, not SQL."""
    r = SqliteRepo(tmp_path / "sarthi.db")
    try:
        evil = "x'; DROP TABLE chains; --"
        assert asyncio.run(r.get_chain(evil)) is None
        assert r._conn.execute("SELECT count(*) FROM chains").fetchone()[0] == 0
    finally:
        r.close()


def test_factory_picks_backend(tmp_path):
    from app.config import get_settings

    settings = get_settings().model_copy(
        update={"repo_backend": "sqlite", "db_path": tmp_path / "f.db"}
    )
    r = build_repo(settings)
    assert isinstance(r, SqliteRepo)
    r.close()
    assert isinstance(
        build_repo(settings.model_copy(update={"repo_backend": "memory"})), MemoryRepo
    )
    assert sqlite3.sqlite_version_info >= (3, 24, 0)  # UPSERT support

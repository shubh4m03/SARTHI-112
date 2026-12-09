"""Startup: settings fail fast, idempotent demo seed, SQLite-backed lifespan."""

import asyncio
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

import app.repo as repo_pkg
from app.config import Settings, get_settings
from app.domain.registry import derive_status
from app.domain.seed import load_seed, seed_registry
from app.main import create_app
from app.repo import MemoryRepo, SqliteRepo, set_repo
from app.schemas import ChainState, CheckSnapshot, MsgType, StoredCard
from app.security import limiter
from tests.conftest import CONSOLE, NOW, chain, msg

REQUIRED = {
    "GEMINI_API_KEY": "k",
    "CARD_HMAC_KEY": "c" * 32,
    "CONSOLE_ADMIN_TOKEN": "t" * 16,
}
ALL_ENV = (
    *REQUIRED,
    "GEMINI_MODEL",
    "GEMINI_FALLBACK_MODEL",
    "GEMINI_DAILY_CALL_CAP",
    "DEMO_FIXTURES",
    "DB_PATH",
    "REPO_BACKEND",
)


@pytest.fixture
def clean_env(monkeypatch):
    for name in ALL_ENV:
        monkeypatch.delenv(name, raising=False)
    return monkeypatch


# ---------------------------------------------------------------- settings


@pytest.mark.parametrize("missing", list(REQUIRED))
def test_startup_fails_fast_without_required_secret(clean_env, missing):
    for name, value in REQUIRED.items():
        if name != missing:
            clean_env.setenv(name, value)
    with pytest.raises(ValidationError) as exc:
        Settings(_env_file=None)
    assert missing.lower() in str(exc.value)


@pytest.mark.parametrize(
    ("name", "value"), [("CARD_HMAC_KEY", "c" * 31), ("CONSOLE_ADMIN_TOKEN", "t" * 15)]
)
def test_short_secrets_rejected_without_echo(clean_env, name, value):
    for k, v in REQUIRED.items():
        clean_env.setenv(k, v)
    clean_env.setenv(name, value)
    with pytest.raises(ValidationError) as exc:
        Settings(_env_file=None)
    assert value not in str(exc.value)


def test_defaults_and_env_names(clean_env, tmp_path):
    for k, v in REQUIRED.items():
        clean_env.setenv(k, v)
    s = Settings(_env_file=None)
    assert s.gemini_model == "gemini-3.1-flash-lite"
    assert s.gemini_fallback_model == "gemini-3.5-flash-lite"
    assert s.gemini_daily_call_cap == 400
    assert s.demo_fixtures is False
    assert s.repo_backend == "sqlite"
    assert s.db_path.as_posix() == "/data/sarthi.db"
    clean_env.setenv("GEMINI_DAILY_CALL_CAP", "50")
    clean_env.setenv("DEMO_FIXTURES", "1")
    clean_env.setenv("DB_PATH", str(tmp_path / "x.db"))
    clean_env.setenv("REPO_BACKEND", "memory")
    s = Settings(_env_file=None)
    assert (s.gemini_daily_call_cap, s.demo_fixtures, s.repo_backend) == (50, True, "memory")
    assert s.db_path == tmp_path / "x.db"
    clean_env.setenv("GEMINI_DAILY_CALL_CAP", "0")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)
    clean_env.setenv("GEMINI_DAILY_CALL_CAP", "1")
    clean_env.setenv("REPO_BACKEND", "firestore")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_removed_settings_are_gone():
    fields = Settings.model_fields
    for removed in (
        "google_cloud_project",
        "google_cloud_location",
        "maps_api_key",
        "analysis_hmac_key",
        "console_token",
    ):
        assert removed not in fields


# ---------------------------------------------------------------- seed


def _states(chains, now):
    return {c.chain_id: derive_status(c, now).state for c in chains}


async def test_seed_twice_gives_same_chains():
    repo = MemoryRepo()
    first = await seed_registry(repo, NOW)
    assert first == len(load_seed(NOW))
    before = await repo.list_chains()
    await seed_registry(repo, NOW)
    assert await repo.list_chains() == before


async def test_seed_replaces_expired_demo_chain():
    repo = MemoryRepo()
    old = NOW - timedelta(days=30)
    await seed_registry(repo, old)
    assert _states(await repo.list_chains(), NOW)["pb-flood-ludhiana"] is ChainState.EXPIRED
    await seed_registry(repo, NOW)
    fresh = await repo.get_chain("pb-flood-ludhiana")
    assert derive_status(fresh, NOW).state is ChainState.ACTIVE
    assert fresh == next(c for c in load_seed(NOW) if c.chain_id == "pb-flood-ludhiana")


async def test_seed_keeps_console_changes_and_other_chains():
    repo = MemoryRepo()
    await seed_registry(repo, NOW)
    custom = chain(msg("x1"), chain_id="custom")
    await repo.put_chain(custom)
    seeded = await repo.get_chain("pb-flood-ludhiana")
    cancel = msg("cancel-1", MsgType.CANCEL, sent_h=0, references=seeded.messages[-1].identifier)
    cancelled = await repo.append_message("pb-flood-ludhiana", cancel)
    later = NOW + timedelta(hours=1)
    await seed_registry(repo, later)
    assert await repo.get_chain("pb-flood-ludhiana") == cancelled
    assert await repo.get_chain("custom") == custom
    # A missing demo chain is inserted again.
    assert {c.chain_id for c in load_seed(NOW)} <= {c.chain_id for c in await repo.list_chains()}
    # Console reset (force) restores the sample.
    await seed_registry(repo, later, force=True)
    restored = await repo.get_chain("pb-flood-ludhiana")
    assert derive_status(restored, later).state is ChainState.ACTIVE


# ---------------------------------------------------------------- lifespan on SQLite


def _close_current_repo() -> None:
    current = repo_pkg._repo
    if isinstance(current, SqliteRepo):
        current.close()
    set_repo(None)


def test_lifespan_seeds_sqlite_and_keeps_console_cancel(tmp_path, monkeypatch):
    settings = get_settings()
    db = tmp_path / "data" / "sarthi.db"
    monkeypatch.setattr(settings, "repo_backend", "sqlite")
    monkeypatch.setattr(settings, "db_path", db)
    monkeypatch.setattr(settings, "static_dir", tmp_path)
    limiter.reset()
    set_repo(None)
    try:
        with TestClient(create_app()) as c:
            r = c.post("/api/console/chains/pb-flood-ludhiana/cancel", headers=CONSOLE, json={})
            assert r.status_code == 200
            assert r.json()["state"] == "CANCELLED"
        _close_current_repo()  # simulate a restart: a fresh repo on the same file
        with TestClient(create_app()) as c:
            states = {
                v["chain_id"]: v["state"]
                for v in c.get("/api/console/chains", headers=CONSOLE).json()
            }
        assert states["pb-flood-ludhiana"] == "CANCELLED"
        assert states["pb-rain-jalandhar"] == "UPDATED"
        assert db.exists()
    finally:
        _close_current_repo()


def test_lifespan_purges_expired_cards(tmp_path, monkeypatch):
    db = tmp_path / "sarthi.db"
    pre = SqliteRepo(db)
    now = NOW.replace(year=2000)
    asyncio.run(
        pre.put_card(
            StoredCard(
                id_hash="gone",
                kind="check",
                created_at=now,
                expire_at=now + timedelta(hours=1),
                check=CheckSnapshot(
                    claim_fields=[], chain_id=None, fail_closed=True, match_reasons=[]
                ),
            )
        )
    )
    pre.close()
    settings = get_settings()
    monkeypatch.setattr(settings, "repo_backend", "sqlite")
    monkeypatch.setattr(settings, "db_path", db)
    monkeypatch.setattr(settings, "static_dir", tmp_path)
    monkeypatch.setattr(settings, "seed_demo_data", False)
    set_repo(None)
    try:
        with TestClient(create_app()):
            pass
        after = SqliteRepo(db)
        try:
            assert after._conn.execute("SELECT count(*) FROM cards").fetchone()[0] == 0
        finally:
            after.close()
    finally:
        _close_current_repo()

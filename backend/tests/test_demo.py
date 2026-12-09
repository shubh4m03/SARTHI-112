"""Self-running revocation demo: future-dated messages, live-derived cards, isolation, expiry."""

import asyncio
from datetime import UTC, datetime, timedelta

import pytest

from app.domain.registry import derive_status, history
from app.gemini.client import set_llm
from app.repo import SqliteRepo
from app.routers import cards as cards_router
from app.routers import demo as demo_router
from app.schemas import ChainState, MsgType
from app.security import limiter
from app.services.demo import (
    ALERT_HEADLINE,
    DEMO_TTL,
    UPDATE_HEADLINE,
    demo_chain,
)
from tests.conftest import NOW, chain, msg
from tests.fakes import FakeLLM


class Clock:
    def __init__(self) -> None:
        self.t = datetime.now(UTC)

    def __call__(self) -> datetime:
        return self.t

    def at(self, start: datetime, seconds: float) -> None:
        self.t = start + timedelta(seconds=seconds)


@pytest.fixture
def clock(monkeypatch) -> Clock:
    c = Clock()
    monkeypatch.setattr(demo_router, "now_utc", c)
    monkeypatch.setattr(cards_router, "now_utc", c)
    return c


@pytest.fixture
def llm():
    fake = FakeLLM()
    set_llm(fake)
    yield fake
    set_llm(None)


def start(client) -> tuple[str, datetime]:
    r = client.post("/api/demo/start")
    assert r.status_code == 201
    sid = r.json()["session_id"]
    body = client.get(f"/api/demo/{sid}").json()
    return sid, datetime.fromisoformat(body["started_at"])


def card(client, card_id: str) -> dict:
    r = client.get(f"/api/cards/{card_id}")
    assert r.status_code == 200
    return r.json()


# ---------------------------------------------------------------- effective_at in the registry


def test_prestaged_message_is_invisible_until_effective_at():
    c = demo_chain("demo-abcdefgh", NOW)
    assert derive_status(c, NOW).state is ChainState.ACTIVE  # type: ignore[union-attr]
    before = derive_status(c, NOW + timedelta(seconds=11.9))
    assert before is not None and before.version == 1 and before.integrity_ok
    assert [h.headline for h in history(c, NOW + timedelta(seconds=11))] == [ALERT_HEADLINE]
    after = derive_status(c, NOW + timedelta(seconds=12))
    assert after is not None and after.state is ChainState.UPDATED
    assert after.current.headline == UPDATE_HEADLINE
    assert after.changed_at == NOW + timedelta(seconds=12)
    assert [h.headline for h in history(c, NOW + timedelta(seconds=12))][-1] == UPDATE_HEADLINE


def test_existing_chains_without_effective_at_are_unchanged():
    c = chain(msg("a1"), msg("u1", MsgType.UPDATE, sent_h=-1, references="a1"))
    assert all(m.effective_at is None for m in c.messages)
    status = derive_status(c, NOW)
    assert status is not None and status.state is ChainState.UPDATED
    assert status.changed_at == NOW - timedelta(hours=1)
    future = chain(msg("a1"), msg("u1", MsgType.UPDATE, sent_h=1, references="a1"))
    assert derive_status(future, NOW).version == 1  # type: ignore[union-attr]


# ---------------------------------------------------------------- the session over time


def test_demo_runs_verified_superseded_conflict(client, clock, llm):
    sid, t0 = start(client)
    clock.at(t0, 0)
    body = client.get(f"/api/demo/{sid}").json()
    assert body["forward_card_id"] is None
    assert [s["state"] for s in body["timeline"]] == ["current", "upcoming", "upcoming"]
    assert [s["at_s"] for s in body["timeline"]] == [0, 12, 24]
    action_id = body["action_card_id"]

    a = card(client, action_id)
    assert a["verdict"] == "OFFICIAL_ACTIVE"
    assert a["official"]["headline"] == ALERT_HEADLINE
    assert a["official"]["demo_sample"] is True
    assert {f["field"]: f["status"] for f in a["claim_fields"]}["hazard"] == "VERIFIED"

    clock.at(t0, 11)
    assert card(client, action_id)["verdict"] == "OFFICIAL_ACTIVE"
    assert client.get(f"/api/demo/{sid}").json()["forward_card_id"] is None

    clock.at(t0, 12)
    a = card(client, action_id)
    assert a["verdict"] == "OFFICIAL_UPDATED"  # shown as SUPERSEDED
    assert a["official"]["state"] == "UPDATED"
    assert a["official"]["headline"] == UPDATE_HEADLINE  # the replacement
    assert a["official"]["version"] == 2
    body = client.get(f"/api/demo/{sid}").json()
    assert [s["state"] for s in body["timeline"]] == ["done", "current", "upcoming"]

    clock.at(t0, 23)
    assert client.get(f"/api/demo/{sid}").json()["forward_card_id"] is None
    clock.at(t0, 24)
    body = client.get(f"/api/demo/{sid}").json()
    assert [s["state"] for s in body["timeline"]] == ["done", "done", "current"]
    f = card(client, body["forward_card_id"])
    assert f["verdict"] == "OFFICIAL_UPDATED"
    assert f["risk"]["action"] == "DO_NOT_FORWARD"
    assert f["risk"]["tone"] == "urgent"
    assert "contradicts_active_alert" in f["risk"]["reasons"]
    assert f["risk"]["share_ok"] is False
    assert f["risk"]["call_112"] == "tel:112"
    direction = next(x for x in f["claim_fields"] if x["field"] == "direction")
    assert direction["status"] != "VERIFIED"

    clock.at(t0, 31)
    body = client.get(f"/api/demo/{sid}").json()
    assert [s["state"] for s in body["timeline"]] == ["done", "done", "done"]
    assert llm.calls == []  # zero Gemini calls


def test_demo_etag_304(client, clock):
    sid, t0 = start(client)
    clock.at(t0, 1)
    r = client.get(f"/api/demo/{sid}")
    etag = r.headers["etag"]
    clock.at(t0, 5)  # `now` moved, nothing shown changed
    assert client.get(f"/api/demo/{sid}", headers={"If-None-Match": etag}).status_code == 304
    clock.at(t0, 12)
    assert client.get(f"/api/demo/{sid}", headers={"If-None-Match": etag}).status_code == 200


def test_demo_is_isolated_from_registry_and_feed(client, clock, repo):
    feed_before = client.get("/api/headlines").json()
    sid, _ = start(client)
    assert sid.startswith("demo-")
    chains = asyncio.run(repo.list_chains())
    assert all(not c.chain_id.startswith("demo-") for c in chains)
    assert asyncio.run(repo.get_chain(sid)) is not None
    assert client.get("/api/headlines").json()["items"] == feed_before["items"]


def test_two_sessions_are_independent(client, clock):
    a, _ = start(client)
    b, _ = start(client)
    assert a != b
    ja, jb = client.get(f"/api/demo/{a}").json(), client.get(f"/api/demo/{b}").json()
    assert ja["action_card_id"] != jb["action_card_id"]


def test_demo_expires_and_is_purged(client, clock, repo):
    sid, t0 = start(client)
    action_id = client.get(f"/api/demo/{sid}").json()["action_card_id"]
    clock.t = t0 + DEMO_TTL
    assert client.get(f"/api/demo/{sid}").status_code == 404
    assert asyncio.run(repo.purge_expired(t0 + DEMO_TTL)) >= 3  # chain + two cards
    assert asyncio.run(repo.get_chain(sid)) is None
    clock.at(t0, 1)
    assert client.get(f"/api/cards/{action_id}").status_code == 404


@pytest.mark.parametrize("sid", ["c1", "demo-", "demo-../../x", "pb-flood-ludhiana"])
def test_unknown_or_non_demo_sessions_are_404(client, sid):
    assert client.get(f"/api/demo/{sid}").status_code == 404


def test_demo_start_rate_limited(client):
    limiter.reset()
    codes = [client.post("/api/demo/start").status_code for _ in range(6)]
    assert codes[:5] == [201] * 5
    assert codes[5] == 429


def test_sqlite_repo_isolates_and_purges_demo_chains(tmp_path):
    repo = SqliteRepo(tmp_path / "t.db")
    try:
        asyncio.run(repo.put_chain(chain(msg("a1"))))
        asyncio.run(repo.put_chain(demo_chain("demo-abcdefgh", NOW)))
        assert [c.chain_id for c in asyncio.run(repo.list_chains())] == ["c1"]
        assert asyncio.run(repo.get_chain("demo-abcdefgh")) is not None
        assert asyncio.run(repo.purge_expired(NOW + DEMO_TTL - timedelta(seconds=1))) == 0
        assert asyncio.run(repo.purge_expired(NOW + DEMO_TTL)) == 1
        assert asyncio.run(repo.get_chain("demo-abcdefgh")) is None
        assert asyncio.run(repo.get_chain("c1")) is not None
    finally:
        repo.close()

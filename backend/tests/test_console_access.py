"""Strict access to the authority desk: token gate on every /api/console/* route, per-IP lockout,
noindex headers, and the desk's whoami / overview endpoints."""

import logging
import re
from collections.abc import Iterator
from datetime import timedelta
from typing import Any

import pytest
from fastapi.routing import APIRoute

from app.domain.cards import hash_card_id
from app.main import create_app
from app.repo import now_utc
from app.routers.console_headlines import simulated_title
from app.schemas import StoredCard
from app.security import (
    CONSOLE_MAX_FAILURES,
    ConsoleLockout,
    console_lockout,
    is_console_path,
)
from tests.conftest import CONSOLE

WRONG = {"Authorization": "Bearer wrong-token-wrong-token"}


def _walk(routes: list[Any], prefix: str = "") -> Iterator[tuple[str, set[str]]]:
    for route in routes:
        inner = getattr(route, "original_router", None)  # FastAPI >= 0.16x wraps included routers
        if inner is not None:
            yield from _walk(inner.routes, prefix + route.include_context.prefix)
        elif isinstance(route, APIRoute):
            yield prefix + route.path, route.methods


def _console_routes() -> list[tuple[str, str]]:
    """Every (method, path) under /api/console, read from the app so new endpoints are covered."""
    out = []
    for path, methods in _walk(create_app().routes):
        if path.startswith("/api/console"):
            concrete = re.sub(r"\{[^}]+\}", "x", path)
            out.extend((method, concrete) for method in sorted(methods))
    return out


CONSOLE_ROUTES = _console_routes()


def test_route_enumeration_finds_the_desk_endpoints():
    paths = {p for _, p in CONSOLE_ROUTES}
    for expected in (
        "/api/console/whoami",
        "/api/console/overview",
        "/api/console/chains",
        "/api/console/reset",
        "/api/console/headlines",
    ):
        assert expected in paths
    assert len(CONSOLE_ROUTES) >= 10


@pytest.mark.parametrize(("method", "path"), CONSOLE_ROUTES)
def test_every_console_endpoint_rejects_missing_and_wrong_tokens(client, method, path):
    for headers in ({}, WRONG, {"Authorization": "wrong-token-no-bearer"}):
        r = client.request(method, path, headers=headers, json={})
        assert r.status_code == 401, (method, path, headers)
        assert r.json() == {"detail": "Unauthorized."}  # nothing about why
        assert r.headers["X-Robots-Tag"] == "noindex, nofollow"


def test_unknown_console_paths_are_gated_too(client):
    assert client.get("/api/console/nope").status_code == 401
    assert client.get("/api/console/reset").status_code == 401  # wrong method, still 401
    assert client.get("/api/console/nope", headers=CONSOLE).status_code == 404
    assert client.get("/api/nope").status_code == 404  # other APIs unaffected


def test_whoami_accepts_only_the_right_token(client):
    r = client.get("/api/console/whoami", headers=CONSOLE)
    assert r.status_code == 200
    assert r.json() == {"ok": True, "role": "authority", "simulated": True}
    assert r.headers["X-Robots-Tag"] == "noindex, nofollow"
    assert client.get("/api/console/whoami").status_code == 401


def test_lockout_after_five_failures_blocks_even_the_right_token(client, caplog, capsys):
    secret = CONSOLE["Authorization"].removeprefix("Bearer ")
    caplog.set_level(logging.WARNING)
    for _ in range(CONSOLE_MAX_FAILURES):
        assert client.get("/api/console/whoami", headers=WRONG).status_code == 401
    sixth = client.get("/api/console/whoami", headers=WRONG)
    assert sixth.status_code == 429
    assert sixth.headers["X-Robots-Tag"] == "noindex, nofollow"
    assert client.get("/api/console/whoami", headers=CONSOLE).status_code == 429
    assert client.get("/api/console/chains", headers=CONSOLE).status_code == 429
    # Public endpoints are not affected by a console lockout.
    assert client.get("/api/health").status_code == 200
    # Token values never reach the logs.
    out = capsys.readouterr()
    logs = caplog.text + out.out + out.err
    assert "console_auth_failed" in logs
    assert "wrong-token" not in logs and secret not in logs


def test_lockout_is_per_ip(client):
    for _ in range(CONSOLE_MAX_FAILURES):
        client.get("/api/console/whoami", headers={**WRONG, "X-Forwarded-For": "203.0.113.9"})
    locked = {**CONSOLE, "X-Forwarded-For": "203.0.113.9"}
    assert client.get("/api/console/whoami", headers=locked).status_code == 429
    other = {**CONSOLE, "X-Forwarded-For": "198.51.100.7"}
    assert client.get("/api/console/whoami", headers=other).status_code == 200


def test_lockout_window_expires():
    t = [1000.0]
    lock = ConsoleLockout(max_failures=5, window_s=900, clock=lambda: t[0])
    for _ in range(5):
        lock.fail("1.2.3.4")
    assert lock.locked("1.2.3.4")
    t[0] += 899
    assert lock.locked("1.2.3.4")
    t[0] += 2
    assert not lock.locked("1.2.3.4")
    assert lock.fail("1.2.3.4") == 1


def test_lockout_memory_is_bounded(monkeypatch):
    monkeypatch.setattr("app.security.CONSOLE_MAX_TRACKED_IPS", 3)
    t = [0.0]
    lock = ConsoleLockout(clock=lambda: t[0])
    for i in range(5):
        t[0] += 1
        lock.fail(f"10.0.0.{i}")
    assert len(lock._failures) == 3
    assert "10.0.0.0" not in lock._failures and "10.0.0.4" in lock._failures


def test_success_inside_the_limit_still_works(client):
    for _ in range(CONSOLE_MAX_FAILURES - 1):
        client.get("/api/console/whoami", headers=WRONG)
    assert client.get("/api/console/whoami", headers=CONSOLE).status_code == 200
    console_lockout.reset()


def test_noindex_on_the_console_page_only(client):
    page = client.get("/console")
    assert page.status_code == 200
    assert page.headers["X-Robots-Tag"] == "noindex, nofollow"
    assert "X-Robots-Tag" not in client.get("/").headers
    assert "X-Robots-Tag" not in client.get("/witness").headers
    assert "X-Robots-Tag" not in client.get("/api/health").headers


@pytest.mark.parametrize(
    ("path", "expected"),
    [
        ("/console", True),
        ("/console/", True),
        ("/api/console", True),
        ("/api/console/chains", True),
        ("/consoles", False),
        ("/api/consoleX", False),
        ("/", False),
    ],
)
def test_is_console_path(path, expected):
    assert is_console_path(path) is expected


def test_overview_counts(client, repo):
    import asyncio

    now = now_utc()
    for i in range(2):
        card = StoredCard(
            id_hash=hash_card_id(f"card-{i}-0123456789"),
            kind="witness",
            created_at=now,
            expire_at=now + timedelta(hours=24),
        )
        asyncio.run(repo.put_card(card))
    before = client.get("/api/console/overview", headers=CONSOLE)
    assert before.status_code == 200
    body = before.json()
    assert set(body) == {"active_bulletins", "pending_reports", "cards_today", "changed_today"}
    assert body["cards_today"] == 2
    assert body["active_bulletins"] >= 1
    chains = client.get("/api/console/chains", headers=CONSOLE).json()
    live = next(c for c in chains if c["state"] in ("ACTIVE", "UPDATED"))
    r = client.post(
        f"/api/console/chains/{live['chain_id']}/cancel", json={"note": "Over."}, headers=CONSOLE
    )
    assert r.status_code == 200
    after = client.get("/api/console/overview", headers=CONSOLE).json()
    assert after["changed_today"] == body["changed_today"] + 1


def test_published_titles_are_always_simulated(client):
    r = client.post(
        "/api/console/headlines",
        json={"title": "Shelter open at School 4", "expires_in_min": 60},
        headers=CONSOLE,
    )
    assert r.json()["title"] == "SIMULATED: Shelter open at School 4"
    r = client.post(
        "/api/console/headlines",
        json={"title": "simulated:   Already marked", "expires_in_min": 60},
        headers=CONSOLE,
    )
    assert r.json()["title"] == "SIMULATED: Already marked"
    r = client.post(
        "/api/console/headlines",
        json={"title": "SIMULATED:", "expires_in_min": 60},
        headers=CONSOLE,
    )
    assert r.status_code == 422


def test_simulated_title_caps_length():
    assert len(simulated_title("x" * 500)) == 120
    assert simulated_title("x" * 500).startswith("SIMULATED: x")


def test_sqlite_counts_cards_since(tmp_path):
    import asyncio

    from app.repo.sqlite_repo import SqliteRepo

    async def run() -> int:
        r = SqliteRepo(tmp_path / "t.db")
        now = now_utc()
        for i, age_h in enumerate((1, 30)):
            await r.put_card(
                StoredCard(
                    id_hash=f"h{i}",
                    kind="witness",
                    created_at=now - timedelta(hours=age_h),
                    expire_at=now + timedelta(hours=1),
                )
            )
        return await r.count_cards_since(now - timedelta(hours=2), now)

    assert asyncio.run(run()) == 1


def test_robots_disallows_the_console():
    from pathlib import Path

    robots = Path(__file__).resolve().parents[2] / "frontend" / "public" / "robots.txt"
    assert "Disallow: /console" in robots.read_text(encoding="utf-8").splitlines()

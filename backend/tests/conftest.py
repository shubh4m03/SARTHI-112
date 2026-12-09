import os

# Test configuration, set BEFORE the app is imported (Settings fail fast without secrets).
os.environ.setdefault("GEMINI_API_KEY", "test-gemini-key-not-real")
os.environ.setdefault("CARD_HMAC_KEY", "test-card-hmac-key-0123456789abcdef-not-real")
os.environ.setdefault("CONSOLE_ADMIN_TOKEN", "test-console-admin-token")
os.environ.setdefault("REPO_BACKEND", "memory")

from collections.abc import Iterator  # noqa: E402
from datetime import UTC, datetime, timedelta  # noqa: E402

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.gemini import guard  # noqa: E402
from app.main import create_app  # noqa: E402
from app.repo import MemoryRepo, set_repo  # noqa: E402
from app.schemas import AlertChain, CapMessage, Hazard, MsgType, Severity  # noqa: E402
from app.security import console_lockout, limiter  # noqa: E402

NOW = datetime(2026, 12, 9, 12, 0, tzinfo=UTC)
CONSOLE = {"Authorization": f"Bearer {get_settings().console_admin_token.get_secret_value()}"}


@pytest.fixture(autouse=True)
def _fresh_budgets() -> Iterator[None]:
    """Per-client and per-minute Gemini budgets are process-wide: each test starts empty."""
    guard.budgets.reset()
    console_lockout.reset()
    yield
    guard.budgets.reset()
    console_lockout.reset()


@pytest.fixture
def repo() -> Iterator[MemoryRepo]:
    r = MemoryRepo()
    set_repo(r)
    yield r
    set_repo(None)


@pytest.fixture
def client(tmp_path, monkeypatch, repo) -> Iterator[TestClient]:
    static = tmp_path / "static"
    (static / "assets").mkdir(parents=True)
    (static / "index.html").write_text("<!doctype html><title>SARTHI-112</title>")
    (static / "assets" / "app-abc123.js").write_text("console.log(1)")
    settings = get_settings()
    monkeypatch.setattr(settings, "static_dir", static)
    limiter.reset()
    with TestClient(create_app()) as c:
        yield c


def msg(
    ident: str,
    msg_type: MsgType = MsgType.ALERT,
    *,
    sent_h: float = -2,
    references: str | None = None,
    expires_h: float = 10,
    effective_h: float | None = None,
    severity: Severity = Severity.SEVERE,
    hazard: Hazard = Hazard.FLOOD,
    headline: str = "Flood warning",
) -> CapMessage:
    return CapMessage(
        identifier=ident,
        sender="Test SDMA",
        sent=NOW + timedelta(hours=sent_h),
        msg_type=msg_type,
        references=references,
        hazard=hazard,
        event="Flood",
        severity=severity,
        headline=headline,
        instruction="Move to higher ground.",
        area_desc="Ludhiana",
        area_keywords=["Ludhiana", "लुधियाना", "ਲੁਧਿਆਣਾ"],
        lat=30.9,
        lng=75.85,
        radius_km=20,
        effective=NOW + timedelta(hours=sent_h if effective_h is None else effective_h),
        expires=NOW + timedelta(hours=expires_h),
    )


def chain(*messages: CapMessage, chain_id: str = "c1") -> AlertChain:
    return AlertChain(chain_id=chain_id, messages=list(messages))

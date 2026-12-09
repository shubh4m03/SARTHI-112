import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture
def client(tmp_path, monkeypatch) -> TestClient:
    static = tmp_path / "static"
    (static / "assets").mkdir(parents=True)
    (static / "index.html").write_text("<!doctype html><title>SARTHI-112</title>")
    (static / "assets" / "app-abc123.js").write_text("console.log(1)")
    from app.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "static_dir", static)
    from app.security import limiter

    limiter.reset()
    return TestClient(create_app())

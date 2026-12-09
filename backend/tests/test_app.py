from app.security import SECURITY_HEADERS


def test_healthz(client):
    r = client.get("/api/healthz")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert {"model", "version"} <= body.keys()


def test_security_headers_on_api_and_static(client):
    for path in ("/api/healthz", "/", "/c/some-card", "/assets/app-abc123.js"):
        r = client.get(path)
        for name in SECURITY_HEADERS:
            assert name in r.headers, (path, name)
        csp = r.headers["content-security-policy"]
        assert "frame-ancestors 'none'" in csp
        # PWA: the service worker and manifest load from our own origin only.
        assert "worker-src 'self'" in csp
        assert "manifest-src 'self'" in csp


def test_spa_fallback_and_cache_headers(client):
    r = client.get("/report")
    assert r.status_code == 200
    assert "SARTHI-112" in r.text
    assert r.headers["cache-control"] == "no-cache"
    asset = client.get("/assets/app-abc123.js")
    assert "immutable" in asset.headers["cache-control"]


def test_path_traversal_blocked(client):
    r = client.get("/..%2F..%2Fapp%2Fconfig.py")
    assert "BaseSettings" not in r.text


def test_unknown_api_returns_json_404(client):
    r = client.get("/api/nope")
    assert r.status_code == 404
    assert r.json() == {"detail": "Not found."}


def test_head_on_spa_and_assets(client):
    assert client.head("/c/abc").status_code == 200
    assert client.head("/assets/app-abc123.js").status_code == 200


def test_rate_limit_key_ignores_spoofed_first_hop(client):
    from app.security import client_ip

    class R:
        headers = {"x-forwarded-for": "1.2.3.4, 203.0.113.9"}
        client = None

    assert client_ip(R()) == "203.0.113.9"


def test_chunked_post_requires_length(client):
    def gen():
        yield b'{"text": "x"}'

    r = client.post("/api/check", content=gen(), headers={"content-type": "application/json"})
    assert r.status_code == 411


def test_request_id_is_sanitised(client):
    bad = "evil id<script>"
    r = client.get("/api/healthz", headers={"x-request-id": bad})
    assert r.headers["x-request-id"] != bad
    good = client.get("/api/health", headers={"x-request-id": "abc-123"})
    assert good.headers["x-request-id"] == "abc-123"


def test_500_keeps_security_headers(tmp_path, monkeypatch, repo):
    from fastapi.testclient import TestClient

    from app.main import create_app

    app = create_app()

    @app.get("/api/boom")
    async def boom():
        raise RuntimeError("x")

    app.router.routes.insert(0, app.router.routes.pop())
    with TestClient(app, raise_server_exceptions=False) as c:
        r = c.get("/api/boom")
    assert r.status_code == 500
    assert "content-security-policy" in r.headers
    assert "112" in r.json()["detail"]


def test_decompression_bomb_rejected():
    import io

    import pytest
    from fastapi import HTTPException
    from PIL import Image

    from app.security import sanitize_image

    buf = io.BytesIO()
    Image.new("1", (6000, 6000)).save(buf, format="PNG")  # tiny file, 36 MP
    with pytest.raises(HTTPException) as exc:
        sanitize_image(buf.getvalue())
    assert exc.value.status_code == 413


def test_http_client_logs_silenced():
    import logging

    assert logging.getLogger("httpx").getEffectiveLevel() >= logging.WARNING


def test_service_worker_never_immutable_and_manifest_mimetype(client):
    from app.config import get_settings

    static = get_settings().static_dir
    for name in ("sw.js", "registerSW.js", "workbox-1a2b3c4d.js"):
        (static / name).write_text("self.x = 1")
    (static / "manifest.webmanifest").write_text('{"name": "SARTHI-112"}')
    for name in ("sw.js", "registerSW.js", "workbox-1a2b3c4d.js"):
        r = client.get(f"/{name}")
        assert r.status_code == 200, name
        assert r.headers["cache-control"] == "no-cache", name
        assert "javascript" in r.headers["content-type"], name
    m = client.get("/manifest.webmanifest")
    assert m.headers["content-type"].startswith("application/manifest+json")
    assert "immutable" not in m.headers["cache-control"]
    # A nested look-alike is not the root service worker: normal caching rules apply.
    (static / "assets" / "sw.js").write_text("x")
    assert "immutable" in client.get("/assets/sw.js").headers["cache-control"]

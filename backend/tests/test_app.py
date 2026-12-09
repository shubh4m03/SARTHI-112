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


def test_validate_text_max_2000_chars():
    import pytest
    from fastapi import HTTPException

    from app.security import MAX_TEXT_CHARS, validate_text

    assert MAX_TEXT_CHARS == 2000
    assert validate_text("  " + "a" * 2000 + "  ") == "a" * 2000
    with pytest.raises(HTTPException) as exc:
        validate_text("a" * 2001)
    assert exc.value.status_code == 413
    with pytest.raises(HTTPException):
        validate_text("   ")


def test_location_is_gps_only():
    """No map lookups: a named place far from the GPS fix never yields CONFLICT."""
    import asyncio

    from app.schemas import GeoPoint, GroundedStr, Status
    from app.verify.location import verify_location

    text = "Accident near Amritsar bus stand"
    place = GroundedStr(value="Amritsar bus stand", quote="Amritsar bus stand", confidence=0.9)
    nothing = GroundedStr(value=None, quote=None, confidence=0.0)
    gps = GeoPoint(lat=31.2536, lng=75.7037, accuracy_m=20)

    # A named place is never VERIFIED just because GPS exists: the fix may be far from it.
    both, _ = asyncio.run(verify_location(place, text, gps))
    assert both.status is Status.UNCONFIRMED and both.claim == "Amritsar bus stand"
    assert "not checked on a map" in both.reason
    assert both.evidence["gps"] is not None
    spoken, _ = asyncio.run(verify_location(place, text, None))
    assert spoken.status is Status.UNCONFIRMED
    gps_only, _ = asyncio.run(verify_location(nothing, text, gps))
    assert gps_only.status is Status.VERIFIED
    missing, _ = asyncio.run(verify_location(nothing, text, None))
    assert missing.status is Status.MISSING
    weak, warnings = asyncio.run(
        verify_location(nothing, text, gps.model_copy(update={"accuracy_m": 5000}))
    )
    # A rough fix is never VERIFIED, alone or with a named place.
    assert "gps_weak" in warnings and weak.status is Status.UNCONFIRMED
    weak_both, _ = asyncio.run(
        verify_location(place, text, gps.model_copy(update={"accuracy_m": 5000}))
    )
    assert weak_both.status is Status.UNCONFIRMED


def test_maps_module_removed():
    import importlib.util

    assert importlib.util.find_spec("app.services.maps") is None

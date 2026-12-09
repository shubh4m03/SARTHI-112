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
        assert "frame-ancestors 'none'" in r.headers["content-security-policy"]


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

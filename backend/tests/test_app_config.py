"""ANDROID_APK_URL / ANDROID_APK_SHA256: validation, /api/app-config, and the offline.html block."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app import mesh
from app.config import Settings, get_settings
from app.main import create_app
from app.mesh import MESH_ATTRIBUTION, MESH_MARKER, android_apk, apk_problem, render_mesh_block

SHA = "ABCDEF0123456789" * 4
URL = "https://example.org/sarthi-112.apk"
OFFLINE = (
    "<!doctype html><title>Offline</title><h1>Offline help</h1>"
    f'<a href="tel:112">Call 112</a>{MESH_MARKER}<footer>end</footer>'
)


def _settings(**env: str | None) -> Settings:
    return Settings(_env_file=None, **env)  # type: ignore[arg-type]


@pytest.fixture
def apk(monkeypatch) -> Iterator[None]:
    s = get_settings()
    monkeypatch.setattr(s, "android_apk_url", URL)
    monkeypatch.setattr(s, "android_apk_sha256", SHA.lower())
    yield


def _write_offline(html: str) -> None:
    (get_settings().static_dir / "offline.html").write_text(html, encoding="utf-8")


# --- validation -------------------------------------------------------------------------


def test_unset_by_default():
    s = _settings()
    assert s.android_apk_url is None and s.android_apk_sha256 is None


def test_blank_placeholders_mean_unset():
    s = _settings(android_apk_url="", android_apk_sha256="  ")
    assert s.android_apk_url is None and s.android_apk_sha256 is None


def test_valid_pair_is_published_with_lowercase_sha():
    s = _settings(android_apk_url=URL, android_apk_sha256=SHA)
    assert apk_problem(s) is None
    assert android_apk(s) == {"url": URL, "sha256": SHA.lower()}


BAD_URLS = [
    "http://example.org/a.apk",
    "javascript:alert(1)",
    "ftp://example.org/a.apk",
    "https:///no-host.apk",
    "example.org/a.apk",
    'https://example.org/"><script>alert(1)</script>',
    "https://example.org/a b.apk",
    "https://example.org/" + "a" * 500,
]
BAD_SHAS = ["abc", "g" * 64, "a" * 63, "a" * 65, "a" * 32 + " " + "a" * 31]
# Every bad combination: one value alone, a bad URL with a good SHA, a good URL with a bad SHA.
BAD_COMBOS = (
    [pytest.param({"android_apk_url": URL}, id="url-only")]
    + [pytest.param({"android_apk_sha256": SHA}, id="sha-only")]
    + [
        pytest.param({"android_apk_url": u, "android_apk_sha256": SHA}, id=f"url{i}")
        for i, u in enumerate(BAD_URLS)
    ]
    + [
        pytest.param({"android_apk_url": URL, "android_apk_sha256": h}, id=f"sha{i}")
        for i, h in enumerate(BAD_SHAS)
    ]
)


@pytest.mark.parametrize("env", BAD_COMBOS)
def test_bad_combo_never_blocks_settings_and_hides_the_apk(env):
    s = _settings(**env)  # no ValidationError: a bad APK pair must never stop startup
    assert apk_problem(s) is not None
    assert android_apk(s) is None
    assert render_mesh_block(s) == ""


@pytest.mark.parametrize("env", BAD_COMBOS)
def test_bad_combo_app_starts_warns_once_and_hides_the_block(
    env, tmp_path, monkeypatch, repo, request
):
    for key, value in env.items():
        monkeypatch.setenv(key.upper(), value)
    get_settings.cache_clear()
    request.addfinalizer(get_settings.cache_clear)  # later tests get clean settings again
    monkeypatch.setattr(get_settings(), "static_dir", tmp_path)
    (tmp_path / "index.html").write_text("<!doctype html><title>SARTHI-112</title>")
    _write_offline(OFFLINE)
    logs: list[dict[str, object]] = []

    class _Log:  # the logger is cached at import, so record calls on a stand-in
        def warning(self, event: str, **kw: object) -> None:
            logs.append({"event": event, **kw})

    monkeypatch.setattr(mesh, "log", _Log())
    with TestClient(create_app()) as c:
        assert c.get("/api/healthz").status_code == 200
        assert c.get("/api/app-config").json() == {"android_apk": None}
        page = c.get("/offline")
        assert page.status_code == 200
        assert 'class="mesh"' not in page.text and MESH_MARKER not in page.text
    warnings = [e for e in logs if e["event"] == "android_apk_disabled"]
    assert len(warnings) == 1
    assert URL not in str(warnings[0]) and SHA not in str(warnings[0])  # reason only, no values


def test_reads_environment_variables(monkeypatch):
    monkeypatch.setenv("ANDROID_APK_URL", URL)
    monkeypatch.setenv("ANDROID_APK_SHA256", SHA)
    s = _settings()
    assert android_apk(s) == {"url": URL, "sha256": SHA.lower()}


# --- endpoint ---------------------------------------------------------------------------


def test_app_config_null_when_unset(client):
    r = client.get("/api/app-config")
    assert r.status_code == 200
    assert r.json() == {"android_apk": None}
    assert r.headers["cache-control"] == "public, max-age=300"


def test_app_config_when_configured(client, apk):
    r = client.get("/api/app-config")
    assert r.status_code == 200
    assert r.json() == {"android_apk": {"url": URL, "sha256": SHA.lower()}}
    assert r.headers["cache-control"] == "public, max-age=300"
    body = r.text
    for secret in ("gemini_api_key", "card_hmac_key", "console_admin_token"):
        assert getattr(get_settings(), secret).get_secret_value() not in body
    assert "content-security-policy" in r.headers


# --- offline.html injection -------------------------------------------------------------


def test_offline_marker_removed_when_unset(client):
    _write_offline(OFFLINE)
    r = client.get("/offline")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-cache"
    assert MESH_MARKER not in r.text
    assert 'class="mesh"' not in r.text
    assert r.text == OFFLINE.replace(MESH_MARKER, "")


def test_offline_block_rendered_when_configured(client, apk):
    _write_offline(OFFLINE)
    r = client.get("/offline/")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/html")
    assert r.headers["cache-control"] == "no-cache"
    html = r.text
    assert MESH_MARKER not in html
    assert '<section class="mesh"' in html
    assert "Pass verified cards phone-to-phone over Bluetooth" in html
    assert "Open a card here and show its QR or copy its link." in html
    assert "Scan or paste it in the SARTHI-112 Android app." in html
    assert "expired cards are dropped automatically" in html
    assert f'<a class="dl" href="{URL}" rel="noopener">Download Android app (APK)</a>' in html
    assert "Android only · Experimental · unaudited" in html
    assert f'<p class="sha">SHA-256: {SHA.lower()}</p>' in html
    assert MESH_ATTRIBUTION in html
    assert "signature" not in html.lower()  # signing is not built yet: never claim it
    assert "style=" not in html and "<script" not in html  # CSP: no inline style/script
    assert 'href="tel:112"' in html and html.endswith("<footer>end</footer>")


def test_offline_block_escapes_url(client, monkeypatch):
    url = "https://example.org/app.apk?a=1&b=2"
    valid = _settings(android_apk_url=url, android_apk_sha256=SHA)  # passes validation
    s = get_settings()
    monkeypatch.setattr(s, "android_apk_url", valid.android_apk_url)
    monkeypatch.setattr(s, "android_apk_sha256", valid.android_apk_sha256)
    _write_offline(OFFLINE)
    html = client.get("/offline").text
    assert 'href="https://example.org/app.apk?a=1&amp;b=2"' in html
    assert "a=1&b=2" not in html


def test_offline_without_marker_served_unchanged(client, apk):
    plain = "<!doctype html><h1>Offline help</h1><p>No marker here.</p>"
    _write_offline(plain)
    r = client.get("/offline")
    assert r.status_code == 200
    assert r.text == plain
    assert 'class="mesh"' not in r.text


def test_spa_index_never_gets_the_block(client, apk):
    (get_settings().static_dir / "index.html").write_text(f"<h1>Home</h1>{MESH_MARKER}")
    assert client.get("/").text == f"<h1>Home</h1>{MESH_MARKER}"

"""The raw HTML (before any JavaScript runs) must be useful: headline, Call 112, numbers."""

import json
import re
import shutil
from pathlib import Path

import pytest

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
NUMBERS = json.loads((FRONTEND / "src" / "data" / "offline_numbers.json").read_text("utf-8"))


@pytest.fixture
def shell_client(client):
    from app.config import get_settings

    static = get_settings().static_dir
    for name in ("index.html", "offline.html"):
        shutil.copy(FRONTEND / name, static / name)
    return client


def _assert_usable_without_js(html: str) -> None:
    assert 'href="tel:112"' in html
    assert "<noscript>" in html and "call 112 now" in html
    for entry in NUMBERS:
        digits = re.sub(r"\D", "", entry["number"])
        assert f'href="tel:{digits}"' in html, entry["number"]
    assert "Verify locally" in html


def test_home_raw_html_has_content(shell_client):
    r = shell_client.get("/")
    assert r.status_code == 200
    html = r.text
    assert "<h1>Information goes stale. Actions shouldn't.</h1>" in html
    for href in ("/demo", "/witness", "/check", "/offline"):
        assert f'href="{href}"' in html
    _assert_usable_without_js(html)


@pytest.mark.parametrize("path", ["/offline", "/offline/"])
def test_offline_is_a_static_page(shell_client, path):
    r = shell_client.get(path)
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-cache"
    html = r.text
    assert "<h1>Offline help</h1>" in html
    assert "Phone panic shortcuts" in html
    _assert_usable_without_js(html)


def test_other_routes_still_get_the_spa_index(shell_client):
    assert "Information goes stale" in shell_client.get("/demo").text


def test_static_pages_have_no_inline_script(shell_client):
    for path in ("/", "/offline"):
        for tag in re.findall(r"<script\b[^>]*>", shell_client.get(path).text):
            assert "src=" in tag, f"inline script on {path}: {tag}"

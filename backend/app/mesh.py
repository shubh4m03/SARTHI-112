"""Optional Android companion app ("Mesh mode"): public config and the no-JS offline block.

Nothing here is secret: the APK URL and its SHA-256 are published so users can verify the
download. Everything is hidden until both ANDROID_APK_URL and ANDROID_APK_SHA256 are set.
"""

import re
from html import escape
from urllib.parse import urlsplit

import structlog

from app.config import Settings

log = structlog.get_logger()
SHA256_HEX = re.compile(r"[0-9a-fA-F]{64}")
MAX_APK_URL_LEN = 500

MESH_MARKER = "<!--MESH_BLOCK-->"
MESH_HEADING = "Pass verified cards phone-to-phone over Bluetooth"
MESH_STEPS = (
    "Open a card here and show its QR or copy its link.",
    "Scan or paste it in the SARTHI-112 Android app.",
    "Nearby SARTHI-112 phones relay it over Bluetooth; expired cards are dropped automatically.",
)
MESH_LABELS = "Android only · Experimental · unaudited"
MESH_ATTRIBUTION = (
    "SARTHI-112 Mesh is built on an open-source BLE mesh messenger (MIT licence), "
    "extended during this hackathon to relay and verify SARTHI-112 cards."
)


def apk_problem(settings: Settings) -> str | None:
    """Why the configured APK pair is unusable, or None when it is fine or simply unset."""
    url, sha = settings.android_apk_url, settings.android_apk_sha256
    if url is None and sha is None:
        return None
    if url is None or sha is None:
        return "ANDROID_APK_URL and ANDROID_APK_SHA256 must be set together"
    parts = urlsplit(url)
    if len(url) > MAX_APK_URL_LEN or parts.scheme != "https" or not parts.hostname:
        return "ANDROID_APK_URL must be an https:// URL with a host, at most 500 characters"
    if any(ch.isspace() or ch in "\"'<>`" for ch in url):
        return "ANDROID_APK_URL contains characters not allowed in a URL"
    if not SHA256_HEX.fullmatch(sha):
        return "ANDROID_APK_SHA256 must be exactly 64 hexadecimal characters"
    return None


def android_apk(settings: Settings) -> dict[str, str] | None:
    """The APK link to publish, or None (Mesh block hidden) when unset or invalid."""
    url, sha = settings.android_apk_url, settings.android_apk_sha256
    if url is None or sha is None or apk_problem(settings) is not None:
        return None
    return {"url": url, "sha256": sha.lower()}


def warn_if_misconfigured(settings: Settings) -> None:
    """One startup warning for a bad APK pair. Never raises: the site must stay up."""
    problem = apk_problem(settings)
    if problem is not None:
        log.warning("android_apk_disabled", reason=problem)


def render_mesh_block(settings: Settings) -> str:
    """Server-rendered, HTML-escaped mesh section for offline.html; empty when unconfigured.

    No inline style or script attributes (CSP): shell.css styles the classes.
    """
    apk = android_apk(settings)
    if apk is None:
        return ""
    steps = "".join(f"<li>{escape(step)}</li>" for step in MESH_STEPS)
    return (
        '<section class="mesh" aria-labelledby="mesh-h">'
        '<div class="top"><span>No internet? Mesh mode</span>'
        '<span class="tag">Android · Experimental</span></div>'
        f'<h2 id="mesh-h">{escape(MESH_HEADING)}</h2>'
        "<p>The SARTHI-112 Android app passes cards between nearby phones with no internet, "
        "no SIM data and no sign-in.</p>"
        f"<ol>{steps}</ol>"
        f'<p><a class="dl" href="{escape(apk["url"], quote=True)}" rel="noopener">'
        "Download Android app (APK)</a></p>"
        f'<p class="tag">{escape(MESH_LABELS)}</p>'
        f'<p class="sha">SHA-256: {escape(apk["sha256"])}</p>'
        f'<p class="attr">{escape(MESH_ATTRIBUTION)}</p>'
        "</section>"
    )


def inject_mesh_block(html: str, settings: Settings) -> str:
    """Replace the MESH_MARKER placeholder in `html` with the rendered Mesh block."""
    return html.replace(MESH_MARKER, render_mesh_block(settings))

"""Security controls: headers, upload validation, rate limiting, HMAC tokens, console auth."""

import base64
import hashlib
import hmac
import io
import json
import secrets
import threading
import time
from collections import deque
from collections.abc import Callable
from typing import Any

import structlog
from fastapi import Header, HTTPException, Request
from PIL import Image, UnidentifiedImageError
from slowapi import Limiter
from starlette.formparsers import MultiPartParser
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import JSONResponse, Response

from app.config import get_settings

log = structlog.get_logger()

MAX_TEXT_CHARS = 2000
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_AUDIO_BYTES = 3 * 1024 * 1024
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_IMAGE_PIXELS = 25_000_000  # ~25 MP; the app sends <= 1600 px images anyway
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

CSP = (
    "default-src 'self'; img-src 'self' blob: data:; connect-src 'self'; "
    "media-src 'self' blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; "
    "frame-ancestors 'none'; worker-src 'self'; manifest-src 'self'"
)
SECURITY_HEADERS = {
    "Content-Security-Policy": CSP,
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(self)",
    "Cross-Origin-Opener-Policy": "same-origin",
    "X-Frame-Options": "DENY",
}


MAX_BODY_BYTES = 8 * 1024 * 1024
# Keep multipart uploads in memory (never spooled to disk). The body cap bounds memory use.
MultiPartParser.spool_max_size = MAX_BODY_BYTES


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Enforce the request body cap and add security headers to every response."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        """Reject oversized or length-less bodies, run the app, then set security headers."""
        length = request.headers.get("content-length")
        if length is not None and (not length.isdigit() or int(length) > MAX_BODY_BYTES):
            response: Response = JSONResponse({"detail": "Request too large."}, status_code=413)
        elif length is None and request.method in ("POST", "PUT", "PATCH"):
            # Chunked bodies would bypass the size cap: require Content-Length.
            response = JSONResponse({"detail": "Length required."}, status_code=411)
        else:
            try:
                response = await call_next(request)
            except Exception as exc:  # keep security headers on 500s too
                log.error("unhandled_error", error_type=type(exc).__name__)
                response = JSONResponse(
                    {"detail": "Something went wrong. Call 112 directly."}, status_code=500
                )
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        if is_console_path(request.url.path):
            # The authority desk and its API are never indexed (robots.txt also disallows /console).
            response.headers["X-Robots-Tag"] = "noindex, nofollow"
        return response


def is_console_path(path: str) -> bool:
    """/console (the SPA page) and every /api/console/* endpoint."""
    return any(path == p or path.startswith(p + "/") for p in ("/console", "/api/console"))


def client_ip(request: Request) -> str:
    """The client address as seen by the hosting platform's front proxy.

    The proxy APPENDS the connecting address to X-Forwarded-For, so the last entry is the one
    a client cannot forge; earlier entries are whatever the client sent.
    """
    forwarded = request.headers.get("x-forwarded-for", "")
    hops = [h.strip() for h in forwarded.split(",") if h.strip()]
    if hops:
        return hops[-1]
    return request.client.host if request.client else "unknown"


limiter = Limiter(key_func=client_ip)


def validate_text(text: str) -> str:
    """Trimmed text, at most MAX_TEXT_CHARS (2000) characters, or a 4xx."""
    text = text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Text is required.")
    if len(text) > MAX_TEXT_CHARS:
        raise HTTPException(status_code=413, detail="Text is too long.")
    return text


def sanitize_image(data: bytes) -> bytes:
    """Check by magic bytes (Pillow), then re-encode to JPEG to drop all metadata."""
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image is too large.")
    try:
        with Image.open(io.BytesIO(data)) as probe:
            fmt = probe.format
            if probe.width * probe.height > MAX_IMAGE_PIXELS:  # decompression bomb guard
                raise HTTPException(status_code=413, detail="Image is too large.")
            probe.verify()
        if fmt not in ALLOWED_IMAGE_FORMATS:
            raise HTTPException(status_code=415, detail="Unsupported image type.")
        with Image.open(io.BytesIO(data)) as img:
            rgb = img.convert("RGB")
            rgb.thumbnail((1600, 1600))
            out = io.BytesIO()
            rgb.save(out, format="JPEG", quality=85)
            return out.getvalue()
    except HTTPException:
        raise
    except Image.DecompressionBombError as exc:
        raise HTTPException(status_code=413, detail="Image is too large.") from exc
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise HTTPException(status_code=415, detail="Unsupported image type.") from exc


AUDIO_MAGIC = (b"\x1aE\xdf\xa3", b"OggS", b"RIFF", b"ID3", b"\xff\xfb", b"\xff\xf3", b"fLaC")


def validate_audio(data: bytes) -> bytes:
    """Return `data` if it is a supported audio file within the size cap.

    Raises:
        HTTPException: 413 if too large, 415 if the magic bytes are not a known audio format.
    """
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio is too large.")
    is_mp4 = len(data) > 12 and data[4:8] == b"ftyp"
    if not (data.startswith(AUDIO_MAGIC) or is_mp4):
        raise HTTPException(status_code=415, detail="Unsupported audio type.")
    return data


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def sign_payload(payload: dict[str, Any], ttl_s: int | None = None) -> str:
    """HMAC-SHA256 signed, expiring token. Keeps follow-up calls stateless and tamper-proof."""
    settings = get_settings()
    ttl = ttl_s if ttl_s is not None else settings.analysis_token_ttl_s
    body = json.dumps({"p": payload, "exp": int(time.time()) + ttl}, separators=(",", ":"))
    raw = body.encode()
    key = settings.card_hmac_key.get_secret_value().encode()
    sig = hmac.new(key, raw, hashlib.sha256).digest()
    return f"{_b64(raw)}.{_b64(sig)}"


def verify_payload(token: str) -> dict[str, Any]:
    """Return the payload of a token made by `sign_payload`.

    Raises:
        HTTPException: 400 if the token is malformed, its signature is wrong, or it has expired.
    """
    try:
        body_b64, sig_b64 = token.split(".", 1)
        raw = _unb64(body_b64)
        sig = _unb64(sig_b64)
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail="Invalid token.") from exc
    key = get_settings().card_hmac_key.get_secret_value().encode()
    if not hmac.compare_digest(hmac.new(key, raw, hashlib.sha256).digest(), sig):
        raise HTTPException(status_code=400, detail="Invalid token.")
    data = json.loads(raw)
    if int(data["exp"]) < int(time.time()):
        raise HTTPException(status_code=400, detail="Token expired.")
    payload: dict[str, Any] = data["p"]
    return payload


CONSOLE_MAX_FAILURES = 5
CONSOLE_LOCKOUT_S = 15 * 60
CONSOLE_MAX_TRACKED_IPS = 10_000


class ConsoleLockout:
    """Failed console-token attempts per client IP in a sliding window (in memory, per process).

    After `max_failures` failures inside `window_s`, every console request from that IP (even with
    the right token) gets 429 until the oldest failure leaves the window.
    """

    def __init__(
        self,
        max_failures: int = CONSOLE_MAX_FAILURES,
        window_s: float = CONSOLE_LOCKOUT_S,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        """Create an empty tracker.

        Args:
            max_failures: Failures inside the window that lock an IP out.
            window_s: Sliding window length in seconds.
            clock: Monotonic time source (injectable for tests).
        """
        self.max_failures = max_failures
        self.window_s = window_s
        self.clock = clock
        self._failures: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def _recent(self, ip: str, now: float) -> deque[float]:
        hits = self._failures.get(ip)
        if hits is None:
            return deque()
        while hits and now - hits[0] >= self.window_s:
            hits.popleft()
        if not hits:
            del self._failures[ip]
        return hits

    def locked(self, ip: str) -> bool:
        """Return True if `ip` has reached `max_failures` inside the window."""
        with self._lock:
            return len(self._recent(ip, self.clock())) >= self.max_failures

    def fail(self, ip: str) -> int:
        """Record a failure; return the number of failures now inside the window."""
        with self._lock:
            now = self.clock()
            self._recent(ip, now)
            if ip not in self._failures and len(self._failures) >= CONSOLE_MAX_TRACKED_IPS:
                # Bounded memory: forget the IP whose failures are oldest.
                oldest = min(self._failures, key=lambda k: self._failures[k][-1])
                del self._failures[oldest]
            hits = self._failures.setdefault(ip, deque())
            hits.append(now)
            return len(hits)

    def reset(self) -> None:
        """Forget all recorded failures."""
        with self._lock:
            self._failures.clear()


console_lockout = ConsoleLockout()


def check_console_token(request: Request, authorization: str) -> None:
    """Bearer-token guard for the issuing-authority console.

    429 while locked out, else 401 on any missing or wrong token (constant-time compare).
    Never logs the supplied value.
    """
    ip = client_ip(request)
    if console_lockout.locked(ip):
        log.warning("console_auth_locked")
        raise HTTPException(status_code=429, detail="Too many attempts.")
    expected = get_settings().console_admin_token.get_secret_value()
    supplied = authorization.removeprefix("Bearer ").strip()
    if not secrets.compare_digest(supplied.encode(), expected.encode()) or not supplied:
        failures = console_lockout.fail(ip)
        log.warning(
            "console_auth_failed", failures=failures, locked=failures >= CONSOLE_MAX_FAILURES
        )
        raise HTTPException(status_code=401, detail="Unauthorized.")


def require_console(request: Request, authorization: str = Header(default="")) -> None:
    """FastAPI dependency: check the console bearer token from the Authorization header."""
    check_console_token(request, authorization)

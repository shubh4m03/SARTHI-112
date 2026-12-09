"""Security controls: headers, upload validation, rate limiting, HMAC tokens, console auth."""

import base64
import hashlib
import hmac
import io
import json
import secrets
import time
from typing import Any

from fastapi import Header, HTTPException, Request
from PIL import Image, UnidentifiedImageError
from slowapi import Limiter
from starlette.formparsers import MultiPartParser
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import JSONResponse, Response

from app.config import get_settings

MAX_TEXT_CHARS = 2000
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_AUDIO_BYTES = 3 * 1024 * 1024
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}

CSP = (
    "default-src 'self'; img-src 'self' blob: data:; connect-src 'self'; "
    "media-src 'self' blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; "
    "frame-ancestors 'none'"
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
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        length = request.headers.get("content-length")
        if length is not None and (not length.isdigit() or int(length) > MAX_BODY_BYTES):
            response: Response = JSONResponse({"detail": "Request too large."}, status_code=413)
        else:
            response = await call_next(request)
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        return response


def client_ip(request: Request) -> str:
    """First hop of X-Forwarded-For (set by the Cloud Run front end), else the peer."""
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


limiter = Limiter(key_func=client_ip)


def validate_text(text: str) -> str:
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
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise HTTPException(status_code=415, detail="Unsupported image type.") from exc


AUDIO_MAGIC = (b"\x1aE\xdf\xa3", b"OggS", b"RIFF", b"ID3", b"\xff\xfb", b"\xff\xf3", b"fLaC")


def validate_audio(data: bytes) -> bytes:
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
    key = settings.analysis_hmac_key.get_secret_value().encode()
    sig = hmac.new(key, raw, hashlib.sha256).digest()
    return f"{_b64(raw)}.{_b64(sig)}"


def verify_payload(token: str) -> dict[str, Any]:
    try:
        body_b64, sig_b64 = token.split(".", 1)
        raw = _unb64(body_b64)
        sig = _unb64(sig_b64)
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail="Invalid token.") from exc
    key = get_settings().analysis_hmac_key.get_secret_value().encode()
    if not hmac.compare_digest(hmac.new(key, raw, hashlib.sha256).digest(), sig):
        raise HTTPException(status_code=400, detail="Invalid token.")
    data = json.loads(raw)
    if int(data["exp"]) < int(time.time()):
        raise HTTPException(status_code=400, detail="Token expired.")
    payload: dict[str, Any] = data["p"]
    return payload


def require_console(authorization: str = Header(default="")) -> None:
    """Bearer-token guard for the issuing-authority console."""
    expected = get_settings().console_token.get_secret_value()
    supplied = authorization.removeprefix("Bearer ").strip()
    if not supplied or not secrets.compare_digest(supplied.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Unauthorized.")

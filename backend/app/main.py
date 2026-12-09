"""App factory: middleware, API routers, static files with SPA fallback."""

import mimetypes
import re
import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import structlog
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from slowapi.errors import RateLimitExceeded

from app.config import Settings, get_settings
from app.domain.seed import seed_registry
from app.headlines.seed import seed_headlines
from app.logs import configure_logging
from app.mesh import MESH_MARKER, inject_mesh_block, warn_if_misconfigured
from app.repo import get_repo, now_utc
from app.routers import (
    app_config,
    cards,
    check,
    console,
    console_headlines,
    demo,
    headlines,
    health,
    witness,
)
from app.security import (
    SecurityHeadersMiddleware,
    check_console_token,
    is_console_path,
    limiter,
)

log = structlog.get_logger()
REQUEST_ID = re.compile(r"[A-Za-z0-9-]{1,64}")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Log Gemini config, purge expired rows and seed demo data on startup; never block it."""
    settings = get_settings()
    # No startup call to Gemini (it would spend free-tier quota): log the configured names.
    log.info(
        "gemini_config",
        model=settings.gemini_model,
        fallback_model=settings.gemini_fallback_model,
        daily_call_cap=settings.gemini_daily_call_cap,
        demo_fixtures=settings.demo_fixtures,
    )
    warn_if_misconfigured(settings)  # a bad ANDROID_APK_* pair hides the Mesh block, nothing else
    repo = get_repo()
    log.info("repo_ready", backend=settings.repo_backend)
    try:
        purged = await repo.purge_expired(now_utc())
        log.info("repo_purged", rows=purged)
    except Exception as exc:  # housekeeping never blocks startup
        log.error("repo_purge_failed", error_type=type(exc).__name__)
    if settings.seed_demo_data:
        try:
            seeded = await seed_registry(repo, now_utc())
            log.info("registry_seeded", chains=seeded)
            log.info("headlines_seeded", rows=await seed_headlines(repo, now_utc()))
        except Exception as exc:  # never block startup on the demo seed
            log.error("registry_seed_failed", error_type=type(exc).__name__)
    yield


def create_app() -> FastAPI:
    """Build the FastAPI app with middleware, error handlers, API routers and the SPA."""
    configure_logging()
    settings = get_settings()
    app = FastAPI(
        title="SARTHI-112",
        version=settings.version,
        docs_url=None,
        redoc_url=None,
        lifespan=lifespan,
    )
    app.state.limiter = limiter
    _add_middleware(app)
    _add_error_handlers(app)
    _add_routers(app)
    _mount_static(app, settings)
    return app


def _add_middleware(app: FastAPI) -> None:
    """Access log (route, status, latency only), gzip and security headers, in that order."""

    @app.middleware("http")
    async def access_log(request: Request, call_next):  # type: ignore[no-untyped-def]
        # Logs route, status and latency only. Never bodies, text, coordinates or images.
        supplied = request.headers.get("x-request-id", "")
        rid = supplied if REQUEST_ID.fullmatch(supplied) else uuid.uuid4().hex[:16]
        start = time.perf_counter()
        response: Response = await call_next(request)
        response.headers["X-Request-ID"] = rid
        if request.url.path.startswith("/api/"):
            log.info(
                "request",
                request_id=rid,
                route=request.url.path.split("/")[2] if request.url.path.count("/") > 1 else "",
                method=request.method,
                status=response.status_code,
                latency_ms=round((time.perf_counter() - start) * 1000, 1),
            )
        return response

    app.add_middleware(GZipMiddleware, minimum_size=800)
    app.add_middleware(SecurityHeadersMiddleware)


def _add_error_handlers(app: FastAPI) -> None:
    """Plain, safe error bodies: never echo the request back."""

    @app.exception_handler(RateLimitExceeded)
    async def rate_limited(_: Request, __: RateLimitExceeded) -> JSONResponse:
        return JSONResponse({"detail": "Too many requests. Call 112 directly."}, status_code=429)

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, __: RequestValidationError) -> JSONResponse:
        return JSONResponse({"detail": "Invalid request."}, status_code=422)

    @app.exception_handler(Exception)
    async def unhandled(_: Request, exc: Exception) -> JSONResponse:
        log.error("unhandled_error", error_type=type(exc).__name__)
        return JSONResponse({"detail": "Something went wrong. Call 112 directly."}, status_code=500)


def _add_routers(app: FastAPI) -> None:
    """Mount every API router under /api, then a gated catch-all 404 for unknown API paths."""
    for router in (
        health.router,
        app_config.router,
        check.router,
        cards.router,
        console.router,
        console_headlines.router,
        demo.router,
        headlines.router,
        witness.router,
    ):
        app.include_router(router, prefix="/api")

    @app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "DELETE"])
    async def api_not_found(request: Request, rest: str) -> JSONResponse:
        if is_console_path(request.url.path):
            # Unknown console paths are gated too: no probing what exists without the token.
            check_console_token(request, request.headers.get("authorization", ""))
        return JSONResponse({"detail": "Not found."}, status_code=404)


def _mount_static(app: FastAPI, settings: Settings) -> None:
    """Serve the built SPA from the configured static directory."""
    _mount_spa(app, settings.static_dir)


mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("text/javascript", ".js")  # Windows registries can map .js to text/plain
# The service worker and its loaders must be re-checked on every load, or a stale worker
# keeps serving an old app (and old safety rules) long after a deploy.
# Routes served from their own prerendered HTML file instead of the SPA index.
STATIC_PAGES = {"offline": "offline.html"}
SERVICE_WORKER = re.compile(r"(sw|registerSW|workbox-[A-Za-z0-9_-]+)\.js")


def _mount_spa(app: FastAPI, static_dir: Path) -> None:
    """Serve the built React app.

    Hashed assets cache forever; index.html and the service worker never cache.
    """
    root = static_dir.resolve()

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def spa(path: str) -> Response:
        index = root / "index.html"
        candidate = (root / path).resolve()
        if path and candidate.is_file() and candidate.is_relative_to(root):
            if SERVICE_WORKER.fullmatch(path):
                cache = "no-cache"
            elif path.startswith("assets/"):
                cache = "public, max-age=31536000, immutable"
            else:
                cache = "public, max-age=3600"
            return FileResponse(candidate, headers={"Cache-Control": cache})
        # /offline has its own static page so it works with JavaScript disabled.
        page = root / STATIC_PAGES.get(path.rstrip("/"), "index.html")
        if page.is_file():
            if page.name == "offline.html":
                html = page.read_text("utf-8")
                if MESH_MARKER in html:
                    # Server-rendered Mesh mode block (empty until the APK is configured).
                    body = inject_mesh_block(html, get_settings())
                    return HTMLResponse(body, headers={"Cache-Control": "no-cache"})
            return FileResponse(page, headers={"Cache-Control": "no-cache"})
        if index.is_file():
            return FileResponse(index, headers={"Cache-Control": "no-cache"})
        raise HTTPException(status_code=404, detail="Not found.")


app = create_app()

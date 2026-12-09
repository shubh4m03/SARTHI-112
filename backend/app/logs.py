"""JSON structured logs for Cloud Logging. Callers must never pass user content."""

import logging

import structlog


def configure_logging() -> None:
    """Configure stdlib logging and structlog to emit one JSON object per line at INFO."""
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    # httpx logs full request URLs at INFO, which could carry API keys or user content
    # in query strings. Keep third-party HTTP clients at WARNING.
    for name in ("httpx", "httpcore", "google_genai", "urllib3"):
        logging.getLogger(name).setLevel(logging.WARNING)
    structlog.configure(
        processors=[
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.EventRenamer("message"),
            structlog.processors.JSONRenderer(),
        ],
        logger_factory=structlog.PrintLoggerFactory(),
        cache_logger_on_first_use=True,
    )

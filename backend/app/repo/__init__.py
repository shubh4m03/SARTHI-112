"""Storage behind one small interface: in-memory (tests) or SQLite (the deployed service).

Stored: alert chains (the registry), cards (keyed by the SHA-256 of their share id) and the
daily Gemini call count. Reads of cards treat an expired card as not found.
"""

from app.config import Settings
from app.repo.base import ChainConflict, ChainNotFound, Repo, now_utc
from app.repo.memory_repo import MemoryRepo
from app.repo.sqlite_repo import SqliteRepo

__all__ = [
    "ChainConflict",
    "ChainNotFound",
    "MemoryRepo",
    "Repo",
    "SqliteRepo",
    "build_repo",
    "get_repo",
    "now_utc",
    "set_repo",
]

_repo: Repo | None = None


def build_repo(settings: Settings) -> Repo:
    """Factory: REPO_BACKEND=memory -> MemoryRepo, sqlite -> SqliteRepo(DB_PATH)."""
    if settings.repo_backend == "memory":
        return MemoryRepo()
    return SqliteRepo(settings.db_path)


def get_repo() -> Repo:
    """FastAPI dependency. One repo per process."""
    global _repo  # noqa: PLW0603  # process-wide repository singleton
    if _repo is None:
        from app.config import get_settings

        _repo = build_repo(get_settings())
    return _repo


def set_repo(repo: Repo | None) -> None:
    """Replace the process-wide repository (tests pass None to reset it)."""
    global _repo  # noqa: PLW0603  # process-wide repository singleton, reset only by tests
    _repo = repo

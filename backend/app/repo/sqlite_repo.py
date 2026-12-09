"""SQLite storage (stdlib sqlite3) on a single-instance free host.

One connection, guarded by a threading lock; every call runs in a worker thread so the event
loop never blocks on disk. Rows hold pydantic JSON. Cards are keyed by the SHA-256 of their
share id, so a database read never reveals a working link. Expired cards are never returned
and are purged at startup and at most once a minute on writes.
"""

import asyncio
import sqlite3
import tempfile
import threading
import time
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import TypeVar

import structlog

from app.headlines.models import Headline, ModerationEntry
from app.repo.base import (
    DEMO_CHAIN_PREFIX,
    HEADLINE_KEEP,
    MODLOG_KEEP,
    PURGE_EVERY_S,
    ChainConflict,
    ChainNotFound,
    demo_chain_expired,
    iso_utc,
    now_utc,
    usage_cutoff_day,
)
from app.schemas import AlertChain, CapMessage, StoredCard

log = structlog.get_logger()
T = TypeVar("T")

FALLBACK_NAME = "sarthi.db"
SCHEMA = (
    "CREATE TABLE IF NOT EXISTS chains (chain_id TEXT PRIMARY KEY, data TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS cards ("
    "id_hash TEXT PRIMARY KEY, data TEXT NOT NULL, expires_at TEXT NOT NULL)",
    "CREATE INDEX IF NOT EXISTS idx_cards_expires_at ON cards(expires_at)",
    "CREATE TABLE IF NOT EXISTS gemini_usage (day TEXT PRIMARY KEY, calls INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS headlines (id TEXT PRIMARY KEY, data TEXT NOT NULL, "
    "expires_at TEXT NOT NULL, card_hash TEXT UNIQUE)",
    "CREATE TABLE IF NOT EXISTS moderation_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, "
    "data TEXT NOT NULL, at TEXT NOT NULL)",
)
PRAGMAS = (
    "PRAGMA journal_mode=WAL",
    "PRAGMA synchronous=NORMAL",
    "PRAGMA foreign_keys=ON",
    "PRAGMA busy_timeout=5000",
)


def _open(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    # isolation_level=None: autocommit; transactions are opened explicitly (BEGIN IMMEDIATE).
    conn = sqlite3.connect(str(path), check_same_thread=False, isolation_level=None)
    try:
        for pragma in PRAGMAS:
            conn.execute(pragma)
        for stmt in SCHEMA:
            conn.execute(stmt)
    except BaseException:
        conn.close()
        raise
    return conn


def _is_ephemeral(path: Path) -> bool:
    """True for a file under the temp directory or /tmp (lost when the container restarts)."""
    resolved = path.resolve()
    roots = {Path(tempfile.gettempdir()).resolve(), Path("/tmp").resolve()}  # noqa: S108
    return any(resolved == tmp or tmp in resolved.parents for tmp in roots)


class SqliteRepo:
    """Repo backed by one SQLite connection, used from worker threads under a lock."""

    def __init__(self, path: Path) -> None:
        """Open the database at `path`, falling back to the temp directory if it is not writable."""
        try:
            conn = _open(path)
            self.path = path
        except (OSError, sqlite3.OperationalError) as exc:
            fallback = Path(tempfile.gettempdir()) / FALLBACK_NAME
            # The configured path is not writable (e.g. no volume mounted). Data then lives
            # only as long as this container. Logs carry no user data.
            log.warning("db_path_fallback", error_type=type(exc).__name__)
            conn = _open(fallback)
            self.path = fallback
        # A database in a temp directory is wiped by a restart (Render free, Railway with no
        # volume): the daily Gemini count then restarts at 0 while Google's quota does not.
        self.usage_persistent = not _is_ephemeral(self.path)
        if not self.usage_persistent:
            log.warning("usage_not_persistent")
        self._conn = conn
        self._lock = threading.Lock()
        self._last_purge = time.monotonic()

    def close(self) -> None:
        """Close the database connection."""
        with self._lock:
            self._conn.close()

    async def _run(self, fn: Callable[[sqlite3.Connection], T]) -> T:
        def locked() -> T:
            with self._lock:
                return fn(self._conn)

        return await asyncio.to_thread(locked)

    # ------------------------------------------------------------------ chains

    async def list_chains(self) -> list[AlertChain]:
        """Every chain except demo sessions, in insertion order."""

        def q(c: sqlite3.Connection) -> list[str]:
            rows = c.execute(
                "SELECT data FROM chains WHERE substr(chain_id, 1, ?) != ? ORDER BY rowid",
                (len(DEMO_CHAIN_PREFIX), DEMO_CHAIN_PREFIX),
            )
            return [r[0] for r in rows]

        return [AlertChain.model_validate_json(d) for d in await self._run(q)]

    async def get_chain(self, chain_id: str) -> AlertChain | None:
        """The chain with this id, or None."""

        def q(c: sqlite3.Connection) -> str | None:
            row = c.execute("SELECT data FROM chains WHERE chain_id = ?", (chain_id,)).fetchone()
            return None if row is None else str(row[0])

        data = await self._run(q)
        return None if data is None else AlertChain.model_validate_json(data)

    async def put_chain(self, chain: AlertChain) -> None:
        """Insert or replace a chain by its id, keeping its original rowid."""
        data = chain.model_dump_json()

        def q(c: sqlite3.Connection) -> None:
            # Upsert keeps the rowid, so list order stays insertion order (as in MemoryRepo).
            c.execute(
                "INSERT INTO chains (chain_id, data) VALUES (?, ?) "
                "ON CONFLICT(chain_id) DO UPDATE SET data = excluded.data",
                (chain.chain_id, data),
            )

        await self._run(q)

    async def append_message(
        self, chain_id: str, msg: CapMessage, expected_count: int | None = None
    ) -> AlertChain:
        """Append `msg` in one IMMEDIATE transaction; see Repo.append_message."""

        def q(c: sqlite3.Connection) -> AlertChain:
            c.execute("BEGIN IMMEDIATE")
            try:
                row = c.execute(
                    "SELECT data FROM chains WHERE chain_id = ?", (chain_id,)
                ).fetchone()
                if row is None:
                    raise ChainNotFound(chain_id)
                chain = AlertChain.model_validate_json(row[0])
                # Checked inside BEGIN IMMEDIATE: two console actions built from the same
                # version cannot both land (the second would duplicate an identifier).
                if expected_count is not None and len(chain.messages) != expected_count:
                    raise ChainConflict(chain_id)
                updated = chain.model_copy(update={"messages": [*chain.messages, msg]})
                c.execute(
                    "UPDATE chains SET data = ? WHERE chain_id = ?",
                    (updated.model_dump_json(), chain_id),
                )
            except BaseException:
                c.execute("ROLLBACK")
                raise
            c.execute("COMMIT")
            return updated

        return await self._run(q)

    # ------------------------------------------------------------------ cards

    async def put_card(self, card: StoredCard) -> None:
        """Upsert a card, purging expired rows at most once per PURGE_EVERY_S."""
        data = card.model_dump_json()
        expires = iso_utc(card.expire_at)

        def q(c: sqlite3.Connection) -> None:
            c.execute(
                "INSERT INTO cards (id_hash, data, expires_at) VALUES (?, ?, ?) "
                "ON CONFLICT(id_hash) DO UPDATE SET data = excluded.data, "
                "expires_at = excluded.expires_at",
                (card.id_hash, data, expires),
            )

        await self._run(q)
        if time.monotonic() - self._last_purge >= PURGE_EVERY_S:
            await self.purge_expired(now_utc())

    async def get_card(self, id_hash: str) -> StoredCard | None:
        """The card with this id hash, or None when missing or expired."""
        now = iso_utc(now_utc())

        def q(c: sqlite3.Connection) -> str | None:
            row = c.execute(
                "SELECT data FROM cards WHERE id_hash = ? AND expires_at > ?", (id_hash, now)
            ).fetchone()
            return None if row is None else str(row[0])

        data = await self._run(q)
        return None if data is None else StoredCard.model_validate_json(data)

    async def chain_in_use(self, chain_id: str, now: datetime) -> bool:
        """True when an unexpired card was checked against this chain."""
        moment = iso_utc(now)

        def q(c: sqlite3.Connection) -> bool:
            row = c.execute(
                "SELECT 1 FROM cards WHERE expires_at > ? "
                "AND json_extract(data, '$.check.chain_id') = ? LIMIT 1",
                (moment, chain_id),
            ).fetchone()
            return row is not None

        return await self._run(q)

    async def count_cards_since(self, since: datetime, now: datetime) -> int:
        """Count unexpired cards created at or after `since`."""
        moment = iso_utc(now)

        def q(c: sqlite3.Connection) -> list[str]:
            rows = c.execute("SELECT data FROM cards WHERE expires_at > ?", (moment,)).fetchall()
            return [r[0] for r in rows]

        # Cards live at most a day, so parsing the live ones is cheap and timezone-safe.
        return sum(
            1 for d in await self._run(q) if StoredCard.model_validate_json(d).created_at >= since
        )

    # ------------------------------------------------------------------ gemini usage

    async def incr_gemini_calls(self, day: str) -> int:
        """Add one to the call count for `day` in one transaction and return the new count."""

        def q(c: sqlite3.Connection) -> int:
            c.execute("BEGIN IMMEDIATE")
            try:
                c.execute(
                    "INSERT INTO gemini_usage (day, calls) VALUES (?, 1) "
                    "ON CONFLICT(day) DO UPDATE SET calls = calls + 1",
                    (day,),
                )
                row = c.execute("SELECT calls FROM gemini_usage WHERE day = ?", (day,)).fetchone()
            except BaseException:
                c.execute("ROLLBACK")
                raise
            c.execute("COMMIT")
            return int(row[0])

        return await self._run(q)

    async def get_gemini_calls(self, day: str) -> int:
        """The call count for `day` (0 when none recorded)."""

        def q(c: sqlite3.Connection) -> int:
            row = c.execute("SELECT calls FROM gemini_usage WHERE day = ?", (day,)).fetchone()
            return 0 if row is None else int(row[0])

        return await self._run(q)

    # ------------------------------------------------------------------ housekeeping

    async def purge_expired(self, now: datetime) -> int:
        """Delete expired cards, demo chains, old usage days, stale headlines and log rows."""
        self._last_purge = time.monotonic()
        moment = iso_utc(now)
        cutoff = usage_cutoff_day(now)
        headline_cutoff = iso_utc(now - HEADLINE_KEEP)
        log_cutoff = iso_utc(now - MODLOG_KEEP)

        def q(c: sqlite3.Connection) -> int:
            c.execute("BEGIN IMMEDIATE")
            try:
                cards = c.execute("DELETE FROM cards WHERE expires_at <= ?", (moment,)).rowcount
                demo_rows = c.execute(
                    "SELECT chain_id, data FROM chains WHERE substr(chain_id, 1, ?) = ?",
                    (len(DEMO_CHAIN_PREFIX), DEMO_CHAIN_PREFIX),
                ).fetchall()
                demos = [
                    (cid,)
                    for cid, data in demo_rows
                    if demo_chain_expired(AlertChain.model_validate_json(data), now)
                ]
                c.executemany("DELETE FROM chains WHERE chain_id = ?", demos)
                usage = c.execute("DELETE FROM gemini_usage WHERE day < ?", (cutoff,)).rowcount
                heads = c.execute(
                    "DELETE FROM headlines WHERE expires_at <= ?", (headline_cutoff,)
                ).rowcount
                logs = c.execute("DELETE FROM moderation_log WHERE at <= ?", (log_cutoff,)).rowcount
            except BaseException:
                c.execute("ROLLBACK")
                raise
            c.execute("COMMIT")
            return int(cards) + len(demos) + int(usage) + int(heads) + int(logs)

        return await self._run(q)

    # ------------------------------------------------------------------ headlines

    async def put_headline(self, headline: Headline) -> None:
        """Insert or replace a headline by its id."""
        args = (
            headline.id,
            headline.model_dump_json(),
            iso_utc(headline.expires_at),
            headline.linked_card_hash,
        )

        def q(c: sqlite3.Connection) -> None:
            c.execute(
                "INSERT INTO headlines (id, data, expires_at, card_hash) VALUES (?, ?, ?, ?) "
                "ON CONFLICT(id) DO UPDATE SET data = excluded.data, "
                "expires_at = excluded.expires_at",
                args,
            )

        await self._run(q)

    async def get_headline(self, headline_id: str) -> Headline | None:
        """The headline with this id, or None."""

        def q(c: sqlite3.Connection) -> str | None:
            row = c.execute("SELECT data FROM headlines WHERE id = ?", (headline_id,)).fetchone()
            return None if row is None else str(row[0])

        data = await self._run(q)
        return None if data is None else Headline.model_validate_json(data)

    async def list_headlines(self) -> list[Headline]:
        """Every stored headline, in insertion order."""

        def q(c: sqlite3.Connection) -> list[str]:
            return [r[0] for r in c.execute("SELECT data FROM headlines ORDER BY rowid")]

        return [Headline.model_validate_json(d) for d in await self._run(q)]

    async def add_headline_for_card(self, headline: Headline) -> bool:
        """Insert unless a headline already links the same card hash; False if one does."""
        args = (
            headline.id,
            headline.model_dump_json(),
            iso_utc(headline.expires_at),
            headline.linked_card_hash,
        )

        def q(c: sqlite3.Connection) -> bool:
            try:
                c.execute(
                    "INSERT INTO headlines (id, data, expires_at, card_hash) VALUES (?, ?, ?, ?)",
                    args,
                )
            except sqlite3.IntegrityError:
                return False
            return True

        return await self._run(q)

    async def append_moderation(self, entry: ModerationEntry) -> None:
        """Add an entry to the moderation log."""
        args = (entry.model_dump_json(), iso_utc(entry.at))

        def q(c: sqlite3.Connection) -> None:
            c.execute("INSERT INTO moderation_log (data, at) VALUES (?, ?)", args)

        await self._run(q)

    async def list_moderation(self) -> list[ModerationEntry]:
        """The moderation log, oldest first."""

        def q(c: sqlite3.Connection) -> list[str]:
            return [r[0] for r in c.execute("SELECT data FROM moderation_log ORDER BY seq")]

        return [ModerationEntry.model_validate_json(d) for d in await self._run(q)]

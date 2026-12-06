"""Registry storage engines. PostgreSQL uses one transaction fence per logical repository."""

import fcntl
import hashlib
import json
import os
import re
import sqlite3
import time
from pathlib import Path
from typing import Any

from .paths import DATA, atomic_write, encode, read_json


class BackendError(OSError):
    """Sanitized service failure that can cross the RPC/HTTP boundary."""


def postgres_config(root):
    root = Path(root)
    path = root / "postgres.json"
    if not path.exists():
        if (root / "postgres-bound.json").exists():
            raise BackendError(
                "This state directory requires its PostgreSQL connection configuration."
            )
        return None
    if (root / "registry.sqlite3").exists() or (
        root / "provider-effects.sqlite3"
    ).exists():
        raise BackendError(
            "Select an empty PostgreSQL state directory. An existing SQLite ledger requires an explicit migration."
        )
    try:
        config = read_json(path)
    except (OSError, ValueError):
        config = {}
    connection_keys = {
        "service": r"[a-zA-Z][a-zA-Z0-9._-]{0,62}",
        "dsn_env": r"[a-zA-Z_][a-zA-Z0-9_]{0,126}",
    }
    if isinstance(config, dict) and len(config) == 1:
        key, value = next(iter(config.items()))
        if (
            key in connection_keys
            and isinstance(value, str)
            and re.fullmatch(connection_keys[key], value)
        ):
            marker = root / "postgres-bound.json"
            if marker.exists():
                try:
                    identity = read_json(marker)["instance"]
                except (KeyError, OSError, TypeError, ValueError):
                    identity = None
                if not isinstance(identity, str) or not re.fullmatch(
                    r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", identity
                ):
                    raise BackendError(
                        "The enrolled PostgreSQL registry identity is unreadable."
                    )
                config["expected_instance"] = identity
            return config
    raise BackendError(
        "PostgreSQL configuration requires a libpq service name or an environment-variable name."
    )


class PgRow(tuple):
    """Expose the tuple and column lookup operations used by both SQL engines."""

    names: dict[str, int]

    def __new__(cls, values, names):
        row = super().__new__(cls, values)
        row.names = names
        return row

    def __getitem__(self, key):
        return super().__getitem__(self.names[key] if isinstance(key, str) else key)

    def keys(self):
        return self.names.keys()


def pg_rows(cursor):
    names = {
        column.name: index for index, column in enumerate(cursor.description or ())
    }
    return lambda values: PgRow(values, names)


class PgConnection:
    def __init__(self, connection, error_type):
        self.connection = connection
        self.error_type = error_type

    def execute(self, query, params=()):
        # Reducers use static SQL with positional parameters. No value interpolation.
        try:
            if params:
                return self.connection.execute(query.replace("?", "%s"), tuple(params))
            return self.connection.execute(query)
        except self.error_type as error:
            code = error.sqlstate or "connection"
            raise BackendError(
                f"PostgreSQL rejected a registry operation ({code})."
            ) from None

    def now(self):
        value = self.execute("SELECT clock_timestamp()").fetchone()[0]
        return value.isoformat(timespec="microseconds").replace("+00:00", "Z")

    def lock(self, *parts):
        payload = json.dumps(parts, ensure_ascii=False, separators=(",", ":")).encode()
        key = int.from_bytes(hashlib.sha256(payload).digest()[:8], "big", signed=True)
        self.execute("SELECT pg_advisory_xact_lock(?)", (key,))

    def commit(self):
        try:
            self.connection.commit()
        except self.error_type:
            raise BackendError(
                "PostgreSQL could not confirm the transaction."
            ) from None

    def rollback(self):
        try:
            self.connection.rollback()
        except self.error_type:
            # The server rolls back an open transaction when its connection is closed.
            self.close()

    def close(self):
        self.connection.close()


def pg_connect(config):
    try:
        import psycopg
    except ImportError:
        raise BackendError(
            "Install the Kiros postgres extra on this service."
        ) from None
    options: dict[str, Any] = {
        "autocommit": True,
        "row_factory": pg_rows,
        "connect_timeout": 8,
        "options": "-c search_path=kiros_v2,pg_catalog -c timezone=UTC -c lock_timeout=15000",
    }
    try:
        if "service" in config:
            conn = psycopg.connect(service=config["service"], **options)
        else:
            dsn = os.environ.get(config["dsn_env"])
            if not dsn:
                raise BackendError(
                    "The configured PostgreSQL connection environment variable is unavailable."
                )
            conn = psycopg.connect(dsn, **options)
        expected = config.get("expected_instance")
        if expected is not None:
            try:
                row = conn.execute(
                    "SELECT version,instance_id FROM kiros_v2.storage_version WHERE singleton"
                ).fetchone()
            except psycopg.Error as error:
                conn.close()
                if error.sqlstate in {"42P01", "3F000"}:
                    raise BackendError(
                        "The configured PostgreSQL database differs from the enrolled registry."
                    ) from None
                raise
            if row is None or str(row[1]) != expected:
                conn.close()
                raise BackendError(
                    "The configured PostgreSQL database differs from the enrolled registry."
                )
            if row[0] != 1:
                conn.close()
                raise BackendError(
                    "This service cannot operate the installed PostgreSQL schema version."
                )
        return PgConnection(conn, psycopg.Error)
    except psycopg.Error:
        raise BackendError(
            "PostgreSQL is unavailable for the configured connection reference."
        ) from None


def initialize_postgres(config):
    db = pg_connect(config)
    try:
        db.execute("BEGIN ISOLATION LEVEL READ COMMITTED")
        installed = """SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n
                       ON n.oid=c.relnamespace WHERE n.nspname='kiros_v2' AND c.relname='storage_version'"""
        if db.execute(installed).fetchone() is None:
            db.lock("kiros", "schema-migration")
            if db.execute(installed).fetchone() is None:
                db.execute("CREATE SCHEMA IF NOT EXISTS kiros_v2")
                db.execute("SET LOCAL search_path TO kiros_v2, pg_catalog")
                db.execute((DATA / "contracts/postgres.sql").read_text())
        version, instance = db.execute(
            "SELECT version,instance_id FROM kiros_v2.storage_version WHERE singleton"
        ).fetchone()
        if version != 1:
            raise BackendError(
                "This service cannot operate the installed PostgreSQL schema version."
            )
        db.commit()
        return str(instance)
    finally:
        db.close()


class PostgresBackend:
    def __init__(self, root, config):
        self.root = root
        self.config = config

    def connect(self):
        return pg_connect(self.config)

    def initialize(self, scope):
        if "expected_instance" not in self.config:
            instance = initialize_postgres(self.config)
            marker = self.root / "postgres-bound.json"
            # Serialize first enrollment even when configured roots live on a shared filesystem.
            with (self.root / "postgres-enrollment.lock").open("a+b") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                if marker.exists():
                    if read_json(marker) != {"instance": instance}:
                        raise BackendError(
                            "The configured PostgreSQL database differs from the enrolled registry."
                        )
                else:
                    atomic_write(marker, encode({"instance": instance}))
            self.config = dict(self.config, expected_instance=instance)
        db = self.connect()
        try:
            self.begin(db, scope)
            db.execute(
                "INSERT INTO repositories (workspace_id,repository_id) VALUES (?,?) ON CONFLICT DO NOTHING",
                scope,
            )
            db.commit()
        finally:
            db.close()

    @staticmethod
    def begin(db, scope):
        db.execute("BEGIN ISOLATION LEVEL READ COMMITTED")
        db.lock("registry", *scope)


def json_field(db, path, column="document"):
    # All arguments other than the connection are static identifiers in the query definition.
    names = path.split(".")
    if isinstance(db, PgConnection):
        keys = ", ".join("'" + part + "'" for part in names)
        return f"jsonb_extract_path_text(({column})::jsonb, {keys})"
    return f"json_extract({column}, '$.{path}')"


def sql_instant(db, expression):
    if isinstance(db, PgConnection):
        return f"CAST({expression} AS timestamptz)"
    return f"julianday({expression})"


SUPPLEMENT = """
CREATE TABLE IF NOT EXISTS execution_state (
 workspace TEXT, repository TEXT, run TEXT, document TEXT NOT NULL, PRIMARY KEY(workspace,repository,run)
);
CREATE TABLE IF NOT EXISTS artifact_content (
 workspace TEXT, repository TEXT, id TEXT, body BLOB NOT NULL, PRIMARY KEY(workspace,repository,id)
);
CREATE TABLE IF NOT EXISTS visibility_epochs (
 workspace_id TEXT, repository_id TEXT, value INTEGER NOT NULL,
 PRIMARY KEY (workspace_id,repository_id)
);
CREATE TABLE IF NOT EXISTS visibility (
 workspace_id TEXT, repository_id TEXT, kind TEXT, resource_id TEXT, audience TEXT NOT NULL,
 PRIMARY KEY (workspace_id,repository_id,kind,resource_id)
);
CREATE TABLE IF NOT EXISTS objective_sources (
 workspace_id TEXT, repository_id TEXT, system TEXT, event_id TEXT, objective_id TEXT, submitted TEXT,
 PRIMARY KEY (workspace_id,repository_id,system,event_id)
);
CREATE TABLE IF NOT EXISTS registry_cursors (
 token TEXT PRIMARY KEY, workspace_id TEXT, repository_id TEXT, principal TEXT, grants TEXT,
 method TEXT, query TEXT, watermark INTEGER, items TEXT, expires REAL
);
CREATE INDEX IF NOT EXISTS registry_cursor_expiry ON registry_cursors(expires);
CREATE INDEX IF NOT EXISTS registry_cursor_reader ON registry_cursors(workspace_id,repository_id,principal,method,watermark);
CREATE UNIQUE INDEX IF NOT EXISTS event_cursor_position ON registry_cursors(
 workspace_id,repository_id,principal,grants,method,watermark
) WHERE method='event.list';
"""


def execute_script(db, script, skip_pragmas=False):
    statement = ""
    for line in script.splitlines():
        if line.strip().startswith("--"):
            continue
        statement += line + "\n"
        if sqlite3.complete_statement(statement):
            if not (skip_pragmas and statement.strip().upper().startswith("PRAGMA")):
                db.execute(statement)
            statement = ""


class SQLiteBackend:
    def __init__(self, root):
        self.path = root / "registry.sqlite3"

    @staticmethod
    def begin(db, scope):
        db.execute("BEGIN IMMEDIATE")

    def connect(self):
        db = sqlite3.connect(self.path, isolation_level=None, timeout=15)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        return db

    def initialize(self, scope):
        db = self.connect()
        try:
            deadline = time.monotonic() + 15
            while True:
                try:
                    if db.execute("PRAGMA journal_mode").fetchone()[0] != "wal":
                        db.execute("PRAGMA journal_mode = WAL")
                    break
                except sqlite3.OperationalError as error:
                    if (
                        "locked" not in str(error).lower()
                        or time.monotonic() >= deadline
                    ):
                        raise
                    time.sleep(0.02)
            db.execute("BEGIN IMMEDIATE")
            version = db.execute("PRAGMA user_version").fetchone()[0]
            if version == 0:
                execute_script(
                    db, (DATA / "contracts/store.sql").read_text(), skip_pragmas=True
                )
                db.execute("PRAGMA user_version = 2")
            elif version != 2:
                raise ValueError(f"Unsupported registry schema version {version}.")
            execute_script(db, SUPPLEMENT)
            db.execute(
                "INSERT OR IGNORE INTO repositories(workspace_id,repository_id) VALUES (?,?)",
                scope,
            )
            db.commit()
        finally:
            db.close()

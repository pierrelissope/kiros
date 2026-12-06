"""Transactional, scope-bound local implementation of the Kiros RPC boundary."""

import hashlib
import json
import re
import sqlite3
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from functools import lru_cache
from importlib import import_module
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator, FormatChecker

from .paths import DATA

PUBLIC_KINDS = {
    "objective",
    "run",
    "evidence",
    "decision",
    "delivery",
    "artifact",
    "friction",
}
WIRE_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}\Z")


def utc_now():
    return (
        datetime.now(timezone.utc)
        .isoformat(timespec="microseconds")
        .replace("+00:00", "Z")
    )


def canonical(value):
    return json.dumps(
        value,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
    )


@lru_cache(maxsize=1)
def protocol():
    return json.loads((DATA / "contracts/protocol.schema.json").read_text())


@lru_cache(maxsize=4)
def validator(definition):
    schema = protocol()
    return Draft202012Validator(
        {"$defs": schema["$defs"], "$ref": "#/$defs/" + definition},
        format_checker=FormatChecker(),
    )


class RPCError(Exception):
    def __init__(self, code, message, **details):
        super().__init__(message)
        self.code = code
        self.details = details


SUPPLEMENT = """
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


class Context:
    def __init__(self, registry, db, request):
        self.db = db
        self.root = registry.root
        self.repository = registry.repository
        self.transfer_base = registry.transfer_base
        self.scope = registry.scope
        self.key = (self.scope["workspace_id"], self.scope["repository_id"])
        self.principal = registry.principal
        self.capabilities = registry.capabilities
        self.authority = registry.authority
        self.request = request
        self.now = utc_now()

    @staticmethod
    def id(prefix):
        return f"{prefix}-{uuid.uuid4().hex}"

    @staticmethod
    def fail(code, message, **details):
        raise RPCError(code, message, **details)

    def has(self, capability):
        return "*" in self.capabilities or capability in self.capabilities

    def require(self, capability):
        if not self.has(capability):
            self.fail("forbidden", f"This operation requires {capability}.")

    def cas(self, doc):
        if self.request.get("expected_version") != doc["version"]:
            self.fail(
                "version_conflict",
                "The resource version changed.",
                current_version=doc["version"],
            )

    def raw(self, kind, identity):
        row = self.db.execute(
            "SELECT document FROM resources WHERE workspace_id=? AND repository_id=? AND kind=? AND resource_id=?",
            (*self.key, kind, identity),
        ).fetchone()
        return json.loads(row[0]) if row else None

    def visibility_changed(self):
        self.db.execute(
            """INSERT INTO visibility_epochs VALUES (?,?,1)
                        ON CONFLICT(workspace_id,repository_id) DO UPDATE SET value=value+1""",
            self.key,
        )

    def restrict(self, kind, identity, principals):
        if self.raw(kind, identity):
            self.visibility_changed()
        self.db.execute(
            "INSERT OR REPLACE INTO visibility VALUES (?,?,?,?,?)",
            (*self.key, kind, identity, canonical(sorted(set(principals)))),
        )

    def visible(self, kind, identity, doc=None, visited=None):
        visited = set() if visited is None else visited
        if (kind, identity) in visited:
            return False
        visited.add((kind, identity))
        acl = self.db.execute(
            "SELECT audience FROM visibility WHERE workspace_id=? AND repository_id=? AND kind=? AND resource_id=?",
            (*self.key, kind, identity),
        ).fetchone()
        if acl and self.principal not in json.loads(acl[0]):
            return False
        if doc is None:
            doc = self.raw(kind, identity)
        if not doc:
            return True
        if kind == "objective" and doc.get("spec", {}).get("source"):
            binding = self.raw("source_binding", doc["spec"]["source"]["system"])
            if (
                binding
                and "principals" in binding
                and self.principal not in binding["principals"]
            ):
                return False
        subject = doc.get("subject") or doc.get("binding", {}).get("subject") or {}
        for ancestor, key in (("run", "run_id"), ("objective", "objective_id")):
            parent_id = subject.get(key) or doc.get(key)
            if (
                parent_id
                and (ancestor, parent_id) != (kind, identity)
                and not self.visible(ancestor, parent_id, visited=visited.copy())
            ):
                return False
        return True

    def find(self, kind, identity):
        document = self.raw(kind, identity)
        return document if document and self.visible(kind, identity, document) else None

    def get(self, kind, identity):
        document = self.find(kind, identity)
        if document is None:
            self.fail("not_found", f"The {kind} is unavailable in this scope.")
        return document

    def records(self, kind):
        rows = self.db.execute(
            """SELECT resource_id,document FROM resources WHERE workspace_id=? AND repository_id=? AND kind=?
               ORDER BY resource_id""",
            (*self.key, kind),
        )
        result = []
        for identity, data in rows:
            doc = json.loads(data)
            if self.visible(kind, identity, doc):
                result.append(doc)
        return result

    def put(self, kind, identity, doc, event=None, run_id=None):
        version = doc.get("version", 1)
        if kind == "source_binding" and self.raw(kind, identity) != doc:
            self.visibility_changed()
        self.db.execute(
            """INSERT INTO resources VALUES (?,?,?,?,?,?) ON CONFLICT(workspace_id,repository_id,kind,resource_id)
               DO UPDATE SET version=excluded.version, document=excluded.document""",
            (*self.key, kind, identity, version, canonical(doc)),
        )
        if event:
            self.emit(kind, identity, version, event, run_id)
        return doc

    def emit(self, kind, identity, version, event, run_id=None):
        row = self.db.execute(
            "SELECT next_sequence FROM repositories WHERE workspace_id=? AND repository_id=?",
            self.key,
        ).fetchone()
        sequence = row[0]
        self.db.execute(
            "UPDATE repositories SET next_sequence=next_sequence+1 WHERE workspace_id=? AND repository_id=?",
            self.key,
        )
        doc = {
            "event_id": self.id("evt"),
            "scope": self.scope,
            "at": self.now,
            "type": event,
            "resource": kind,
            "resource_id": identity,
            "resource_version": version,
            "actor": self.principal,
        }
        if run_id:
            doc["run_id"] = run_id
        if self.request.get("request_id"):
            doc["request_id"] = self.request["request_id"]
        self.db.execute(
            "INSERT INTO events VALUES (?,?,?,?,?,?,?,?,?,?)",
            (
                *self.key,
                sequence,
                kind,
                identity,
                version,
                event,
                self.principal,
                self.now,
                canonical(doc),
            ),
        )
        return doc

    def page(self, items, params, **projection):
        from .registry_views import page

        return page(self, items, params, **projection)


class Registry:
    def __init__(
        self,
        root,
        scope,
        principal="local-owner",
        capabilities=None,
        *,
        repository=None,
        transfer_base=None,
        authority=None,
    ):
        self.root = Path(root).resolve()
        self.scope = dict(scope)
        if set(self.scope) != {"workspace_id", "repository_id"} or not all(
            isinstance(value, str) and WIRE_ID.fullmatch(value)
            for value in self.scope.values()
        ):
            raise ValueError("Invalid registry scope.")
        self.principal = principal
        self.capabilities = frozenset(
            ({"*"} if principal == "local-owner" else set())
            if capabilities is None
            else capabilities
        )
        self.authority = authority or (
            lambda actor: self.capabilities if actor == self.principal else frozenset()
        )
        self.repository = (
            Path(repository).resolve() if repository is not None else self.root
        )
        self.transfer_base = transfer_base
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.path = self.root / "registry.sqlite3"
        self.initialize()

    def connect(self):
        db = sqlite3.connect(self.path, isolation_level=None, timeout=15)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        return db

    def initialize(self):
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
                (self.scope["workspace_id"], self.scope["repository_id"]),
            )
            db.commit()
        finally:
            db.close()

    @contextmanager
    def transaction(self, request=None):
        db = self.connect()
        try:
            db.execute("BEGIN IMMEDIATE")
            yield Context(self, db, request or {})
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()

    def rpc(self, request):
        valid_input = isinstance(request, dict)
        method = request.get("method") if valid_input else None
        identity = request.get("request_id") if valid_input else None
        response: dict[str, Any] = {
            "version": 2,
            "method": method
            if isinstance(method, str) and WIRE_ID.fullmatch(method)
            else None,
            "request_id": identity
            if isinstance(identity, str) and WIRE_ID.fullmatch(identity)
            else None,
        }
        try:
            if not valid_input:
                raise RPCError("invalid_request", "Expected one JSON request object.")
            if request.get("version") != 2:
                raise RPCError(
                    "unsupported_version", "This registry supports protocol version 2."
                )
            catalog = protocol()["x-methods"]
            if not isinstance(method, str) or method not in catalog:
                raise RPCError("unsupported_method", "Unknown registry method.")
            invalid = next(validator("Request").iter_errors(request), None)
            if invalid:
                field = (
                    ".".join(str(part) for part in invalid.absolute_path) or "request"
                )
                raise RPCError("invalid_request", f"Invalid {field}.", field=field)
            if not self.principal:
                raise RPCError("unauthenticated", "Authentication is required.")
            if request["scope"] != self.scope:
                raise RPCError(
                    "forbidden", "The authenticated binding does not grant this scope."
                )
            wait = request["params"].get("wait_ms", 0) if method == "event.list" else 0
            deadline = time.monotonic() + wait / 1000
            while True:
                with self.transaction(request) as ctx:
                    ctx.require(catalog[method]["capability"])
                    result = self.command(
                        ctx, method, request["params"], catalog[method]["write"]
                    )
                    payload = dict(response, result=result)
                    invalid = next(validator("Success").iter_errors(payload), None)
                    if invalid:
                        path = ".".join(str(part) for part in invalid.absolute_path)
                        raise RPCError(
                            "unavailable",
                            f"The registry could not produce a valid {method} result at {path}.",
                        )
                remaining = deadline - time.monotonic()
                if not wait or result.get("events") or remaining <= 0:
                    break
                time.sleep(min(remaining, 0.1))
            return payload
        except RPCError as error:
            response["error"] = {
                "code": error.code,
                "message": str(error),
                "retryable": error.code in {"unavailable", "rate_limited"},
                **error.details,
            }
        except sqlite3.OperationalError as error:
            if "locked" not in str(error).lower() and "busy" not in str(error).lower():
                raise
            response["error"] = {
                "code": "unavailable",
                "message": "Registry is busy.",
                "retryable": True,
            }
        return response

    def command(self, ctx, method, params, write):
        if (
            write
            and (ctx.root / "restore-paused").exists()
            and method
            not in {
                "delivery.cancel",
                "run.cancel",
                "artifact.revoke",
                "decision.revoke",
            }
        ):
            ctx.fail(
                "invalid_state",
                "The restored registry is paused pending reconciliation.",
            )
        if write:
            key = (*ctx.key, ctx.principal, method, ctx.request["idempotency_key"])
            digest = hashlib.sha256(
                canonical([params, ctx.request.get("expected_version")]).encode()
            ).hexdigest()
            row = ctx.db.execute(
                """SELECT input_digest,result FROM operation_receipts WHERE workspace_id=? AND repository_id=?
                   AND principal_id=? AND method=? AND idempotency_key=?""",
                key,
            ).fetchone()
            if row:
                if row[0] != digest:
                    ctx.fail(
                        "key_reused",
                        "The operation key belongs to a different payload.",
                    )
                value = json.loads(row[1])
                self.check_receipt_visibility(ctx, value)
                return value
        kind = method.split(".")[0]
        module = {
            "objective": "objectives",
            "friction": "friction",
            "contract": "registry_views",
            "state": "registry_views",
            "event": "registry_views",
            "run": "execution",
            "work": "execution",
            "usage": "execution",
        }.get(kind, "delivery")
        handler = import_module("." + module, __package__)
        try:
            result = handler.handle(ctx, method, params)
        except (ValueError, FileNotFoundError):
            if method == "run.start":
                ctx.fail(
                    "invalid_state",
                    "The installed configuration or Git baseline is unavailable.",
                )
            raise
        if write:
            ctx.db.execute(
                "INSERT INTO operation_receipts VALUES (?,?,?,?,?,?,?)",
                (*key, digest, canonical(result)),
            )
        return result

    @staticmethod
    def check_receipt_visibility(ctx, value):
        if not isinstance(value, dict):
            return
        for kind in PUBLIC_KINDS:
            identity = value.get(kind + "_id")
            if identity and not ctx.visible(kind, identity):
                ctx.fail(
                    "forbidden", "The stored receipt is outside the current audience."
                )
        for field in ("work", "subject", "binding", "checkpoint", "material"):
            if field in value:
                Registry.check_receipt_visibility(ctx, value[field])

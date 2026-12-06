"""Fair workspace admission shared by dispatchers and enrolled repository registries."""

import hashlib
import json
import os
import re
import secrets
import signal
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path

from .core import RPCError
from .paths import atomic_write, encode, read_json, state_root
from .setup import installed
from .transport import Client

INITIAL_SECONDS = 30
# An interrupted dispatcher cannot give its old slot to another process before the registry lease lapses.
ACTIVE_SECONDS = 100
ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,255}")
ENV = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")


def _positive(value, label):
    if type(value) is not int or not 1 <= value <= 10000:
        raise ValueError(f"{label} must be a positive integer up to 10000")
    return value


def load(path):
    path = Path(path).resolve()
    value = read_json(path)
    if not isinstance(value, dict) or set(value) != {
        "version",
        "workspace_id",
        "capacity",
        "database",
        "repositories",
    }:
        raise ValueError(
            "Pool configuration requires version, workspace_id, capacity, database and repositories"
        )
    if (
        value.get("version") != 1
        or not isinstance(value.get("workspace_id"), str)
        or not ID.fullmatch(value["workspace_id"])
    ):
        raise ValueError("Pool config requires version 1 and a workspace_id")
    capacity = _positive(value.get("capacity"), "capacity")
    db = value.get("database", {})
    if (
        not isinstance(db, dict)
        or len(db) != 1
        or not isinstance(next(iter(db.values())), str)
    ):
        raise ValueError(
            "The pool database requires one service, dsn_env or sqlite locator"
        )
    if set(db) == {"sqlite"}:
        loc = Path(db["sqlite"])
        if not loc.is_absolute():
            raise ValueError(
                "Pool SQLite database requires an absolute service-owned path"
            )
        db = {"sqlite": str(loc.resolve())}
    elif not (
        (
            set(db) == {"service"}
            and re.fullmatch(r"[a-zA-Z][a-zA-Z0-9._-]{0,62}", db["service"])
        )
        or (set(db) == {"dsn_env"} and ENV.fullmatch(db["dsn_env"]))
    ):
        raise ValueError(
            "Choose a shared PostgreSQL service/dsn_env or single-host SQLite database"
        )
    entries = {}
    if not isinstance(value["repositories"], list) or not value["repositories"]:
        raise ValueError("Pool repositories must be an array of enrolled checkouts")
    for entry in value["repositories"]:
        allowed = {
            "repository_id",
            "checkout",
            "runtime",
            "max_active",
            "kinds",
            "mediated",
            "token_env",
            "principal",
            "argv",
            "state_root",
        }
        if (
            not isinstance(entry, dict)
            or set(entry) - allowed
            or not {"checkout", "repository_id", "runtime"} <= set(entry)
        ):
            raise ValueError(
                "Invalid repository pool fields; credentials must use a token_env name"
            )
        if not all(
            isinstance(entry[k], str) and entry[k]
            for k in ("checkout", "repository_id", "runtime")
        ):
            raise ValueError("Pool repository bindings require nonempty strings")
        if not isinstance(entry.get("mediated", False), bool) or not ID.fullmatch(
            entry["runtime"]
        ):
            raise ValueError("Invalid pool mediation setting or runtime ID")
        if "kinds" in entry and (
            not isinstance(entry["kinds"], list)
            or not entry["kinds"]
            or any(
                kind not in ("implement", "investigate", "verify", "review")
                for kind in entry["kinds"]
            )
        ):
            raise ValueError("Unsupported pool work kind")
        if entry.get("state_root") and not Path(entry["state_root"]).is_absolute():
            raise ValueError("Pool registry state roots must have absolute paths")
        rid = entry.get("repository_id", "")
        if not ID.fullmatch(rid) or rid in entries:
            raise ValueError("Pool repository IDs must be unique wire IDs")
        if not Path(entry["checkout"]).is_absolute():
            raise ValueError("Pool checkouts must have absolute paths")
        checkout = Path(entry["checkout"]).resolve()
        if path.is_relative_to(checkout) or (
            "sqlite" in db and Path(db["sqlite"]).is_relative_to(checkout)
        ):
            raise ValueError(
                "Pool configuration and database must reside outside checkouts"
            )
        root = (
            Path(entry["state_root"]).resolve()
            if entry.get("state_root")
            else state_root(checkout)
        )
        if root.is_relative_to(checkout):
            raise ValueError(
                "The registry state directory must be outside its checkout"
            )
        if (
            entry.get("token_env") and not ENV.fullmatch(entry["token_env"])
        ) or "token" in entry:
            raise ValueError(
                "Pool credentials must be referenced by an environment variable name"
            )
        principal = entry.get("principal", "local-owner")
        if not ID.fullmatch(principal):
            raise ValueError("Invalid pool principal ID")
        cap = _positive(entry.get("max_active", capacity), "max_active")
        if cap > capacity:
            raise ValueError("Per-repository capacity exceeds workspace capacity")
        argv = entry.get("argv")
        if argv is not None and not (
            isinstance(argv, list)
            and argv
            and all(isinstance(s, str) and s for s in argv)
        ):
            raise ValueError("Pool argv must be a non-empty argument array")
        entries[rid] = {
            **entry,
            "checkout": checkout,
            "state_root": root,
            "principal": principal,
            "max_active": cap,
        }
    if not entries:
        raise ValueError("A pool requires at least one repository")
    descriptor = {
        "workspace_id": value["workspace_id"],
        "database": db,
        "capacity": capacity,
        "members": {rid: entry["max_active"] for rid, entry in sorted(entries.items())},
    }
    binding = path.with_name(path.name + ".binding.json")
    if "sqlite" not in db and binding.exists():
        record = read_json(binding)
        if record.get("workspace_id") != descriptor["workspace_id"] or not isinstance(
            record.get("database_instance"), str
        ):
            raise ValueError(
                "This pool's protected instance binding differs from its workspace"
            )
        descriptor["expected_instance"] = record["database_instance"]
    return descriptor, entries


class Ledger:
    """One transactional scheduler per workspace; every issued ticket owns one capacity slot."""

    def __init__(self, descriptor):
        self.spec = descriptor
        self.workspace = descriptor["workspace_id"]
        self.pg = "sqlite" not in descriptor["database"]

    def record(self, db, now, action, hashed="", rid="", work=None):
        db.execute(
            "INSERT INTO pool_history VALUES(?,?,?,?,?,?,?)",
            (
                self.workspace,
                secrets.token_hex(16),
                now,
                hashed[:16],
                rid,
                work,
                action,
            ),
        )

    @contextmanager
    def transaction(self):
        if self.pg:
            from .database import pg_connect

            config = self.spec["database"]
            db = pg_connect(
                {
                    **config,
                    **(
                        {"expected_instance": self.spec["expected_instance"]}
                        if self.spec.get("expected_instance")
                        else {}
                    ),
                }
            )
        else:
            db = sqlite3.connect(
                self.spec["database"]["sqlite"], isolation_level=None, timeout=15
            )
        try:
            if self.pg:
                db.execute("BEGIN")
                db.lock("pool", self.workspace)
                now = float(
                    db.execute(
                        "SELECT extract(epoch from clock_timestamp())"
                    ).fetchone()[0]
                )
            else:
                db.execute("BEGIN IMMEDIATE")
                now = float(
                    db.execute(
                        "SELECT (julianday('now')-2440587.5)*86400.0"
                    ).fetchone()[0]
                )
            if not self.pg:
                db.execute("""CREATE TABLE IF NOT EXISTS pool_workspace(
                    workspace TEXT PRIMARY KEY, policy TEXT NOT NULL, cursor TEXT NOT NULL, paused INTEGER NOT NULL)""")
                db.execute("""CREATE TABLE IF NOT EXISTS pool_slot(
                    workspace TEXT NOT NULL, ticket TEXT NOT NULL, repository TEXT NOT NULL, principal TEXT NOT NULL,
                    expires DOUBLE PRECISION NOT NULL, work TEXT, generation INTEGER, revoked INTEGER NOT NULL,
                    PRIMARY KEY(workspace,ticket))""")
                db.execute("""CREATE TABLE IF NOT EXISTS pool_history(
                    workspace TEXT NOT NULL, event_id TEXT NOT NULL, occurred DOUBLE PRECISION NOT NULL,
                    slot TEXT NOT NULL, repository TEXT NOT NULL, work TEXT, action TEXT NOT NULL,
                    PRIMARY KEY(workspace,event_id))""")
            config_hash = hashlib.sha256(
                encode(
                    {"capacity": self.spec["capacity"], "members": self.spec["members"]}
                )
            ).hexdigest()
            db.execute(
                "INSERT INTO pool_workspace VALUES(?,?,?,0) ON CONFLICT(workspace) DO NOTHING",
                (self.workspace, config_hash, ""),
            )
            policy, cursor, paused = db.execute(
                "SELECT policy,cursor,paused FROM pool_workspace WHERE workspace=?",
                (self.workspace,),
            ).fetchone()
            if policy != config_hash:
                raise ValueError(
                    "Pool hosts disagree about this workspace's capacity or repository membership"
                )
            for hashed, rid, wid in db.execute(
                "SELECT ticket,repository,work FROM pool_slot WHERE workspace=? AND expires<=?",
                (self.workspace, now),
            ).fetchall():
                self.record(db, now, "expired", hashed, rid, wid)
            db.execute(
                "DELETE FROM pool_slot WHERE workspace=? AND expires<=?",
                (self.workspace, now),
            )
            yield db, now, cursor, paused
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()

    def register(self, rid):
        with self.transaction() as (db, now, _, __):
            existing = db.execute(
                "SELECT 1 FROM pool_history WHERE workspace=? AND repository=? AND action='enrolled' LIMIT 1",
                (self.workspace, rid),
            ).fetchone()
            if not existing:
                self.record(db, now, "enrolled", rid=rid)

    def members(self, db):
        rows = db.execute(
            "SELECT DISTINCT repository FROM pool_history WHERE workspace=? AND action='enrolled'",
            (self.workspace,),
        ).fetchall()
        return {r[0] for r in rows}

    def reserve(self, entries, visited):
        with self.transaction() as (db, now, cursor, paused):
            if paused:
                return None, "paused"
            if self.members(db) != set(self.spec["members"]):
                return None, "enrollment_incomplete"
            counts = dict(
                db.execute(
                    "SELECT repository,count(*) FROM pool_slot WHERE workspace=? GROUP BY repository",
                    (self.workspace,),
                ).fetchall()
            )
            if sum(counts.values()) >= self.spec["capacity"]:
                return None, "at_capacity"
            order = sorted(self.spec["members"])
            first = (order.index(cursor) + 1) % len(order) if cursor in order else 0
            for rid in order[first:] + order[:first]:
                if rid in visited or counts.get(rid, 0) >= self.spec["members"][rid]:
                    continue
                token = secrets.token_urlsafe(32)
                hashed = hashlib.sha256(token.encode()).hexdigest()
                db.execute(
                    "INSERT INTO pool_slot VALUES(?,?,?,?,?,NULL,NULL,0)",
                    (
                        self.workspace,
                        hashed,
                        rid,
                        entries[rid]["principal"],
                        now + INITIAL_SECONDS,
                    ),
                )
                db.execute(
                    "UPDATE pool_workspace SET cursor=? WHERE workspace=?",
                    (rid, self.workspace),
                )
                self.record(db, now, "reserved", hashed, rid)
                return (rid, token), "reserved"
            return None, "idle"

    def authorize(
        self, token, rid, principal, work_id=None, generation=None, renew=False
    ):
        hashed = hashlib.sha256(token.encode()).hexdigest()
        with self.transaction() as (db, now, _, paused):
            row = db.execute(
                """SELECT repository,principal,work,generation,revoked FROM pool_slot
                              WHERE workspace=? AND ticket=?""",
                (self.workspace, hashed),
            ).fetchone()
            if (
                not row
                or row[0] != rid
                or row[1] != principal
                or row[4]
                or (paused and row[2] is None)
                or (row[2] is not None and (row[2], row[3]) != (work_id, generation))
            ):
                raise RPCError(
                    "lease_lost" if work_id else "policy_denied",
                    "Workspace pool slot is unavailable for this claim",
                )
            if work_id and row[2] is None:
                self.record(db, now, "claimed", hashed, rid, work_id)
            if work_id and (renew or row[2] is None):
                db.execute(
                    "UPDATE pool_slot SET work=?,generation=?,expires=? WHERE workspace=? AND ticket=?",
                    (work_id, generation, now + ACTIVE_SECONDS, self.workspace, hashed),
                )

    def release(self, token, only_unbound=False):
        hashed = hashlib.sha256(token.encode()).hexdigest()
        with self.transaction() as (db, now, _, __):
            row = db.execute(
                "SELECT repository,work FROM pool_slot WHERE workspace=? AND ticket=?",
                (self.workspace, hashed),
            ).fetchone()
            if row and (not only_unbound or row[1] is None):
                self.record(db, now, "released", hashed, row[0], row[1])
                db.execute(
                    "DELETE FROM pool_slot WHERE workspace=? AND ticket=?",
                    (self.workspace, hashed),
                )

    def control(self, action):
        with self.transaction() as (db, now, cursor, paused):
            if action in ("pause", "cancel", "resume"):
                self.record(db, now, action)
                paused = action != "resume"
                db.execute(
                    "UPDATE pool_workspace SET paused=? WHERE workspace=?",
                    (int(paused), self.workspace),
                )
                if action == "cancel":
                    db.execute(
                        "UPDATE pool_slot SET revoked=1 WHERE workspace=?",
                        (self.workspace,),
                    )
            rows = db.execute(
                """SELECT repository,work,generation,revoked,expires FROM pool_slot
                               WHERE workspace=? ORDER BY repository,expires""",
                (self.workspace,),
            ).fetchall()
            history = db.execute(
                "SELECT occurred,slot,repository,work,action FROM pool_history WHERE workspace=? ORDER BY occurred DESC,event_id DESC LIMIT 25",
                (self.workspace,),
            ).fetchall()
            return {
                "recent_events": [
                    {
                        "at_unix": r[0],
                        "slot": r[1],
                        "repository_id": r[2],
                        "work_id": r[3],
                        "action": r[4],
                    }
                    for r in history
                ],
                "workspace_id": self.workspace,
                "capacity": self.spec["capacity"],
                "enrolled": sorted(self.members(db)),
                "paused": bool(paused),
                "last_repository": cursor or None,
                "slots": [
                    {
                        "repository_id": r[0],
                        "work_id": r[1],
                        "generation": r[2],
                        "revoked": bool(r[3]),
                        "expires_unix": r[4],
                    }
                    for r in rows
                ],
            }


def governed(ctx, token, work_id=None, generation=None, renew=False):
    enrollment = ctx.root / "pool.json"
    durable = ctx.raw("pool-enrollment", "workspace")
    if not durable and not enrollment.exists():
        if token:
            ctx.fail(
                "policy_denied", "Workspace pool has not been enrolled on this registry"
            )
        return
    if not durable or (
        enrollment.exists() and read_json(enrollment) != durable["descriptor"]
    ):
        ctx.fail(
            "policy_denied",
            "Workspace pool enrollment is inconsistent; reconcile at the authoritative registry",
        )
    descriptor = durable["descriptor"]
    if not token:
        ctx.fail(
            "lease_lost" if work_id else "policy_denied",
            "Use the workspace pool to claim this repository's work",
        )
    if (
        descriptor["workspace_id"] != ctx.key[0]
        or ctx.key[1] not in descriptor["members"]
    ):
        ctx.fail(
            "policy_denied",
            "Pool enrollment differs from this repository's authenticated scope",
        )
    Ledger(descriptor).authorize(
        token, ctx.key[1], ctx.principal, work_id, generation, renew
    )


def enroll(spec, entries):
    from . import execution
    from .core import Registry

    # Administrative operation on the authoritative registry host, before admitting pool work.
    if "sqlite" in spec["database"]:
        db_path = Path(spec["database"]["sqlite"])
        db_path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        db_path.touch(mode=0o600, exist_ok=True)
    else:
        from .database import initialize_postgres, pg_connect

        if spec.get("expected_instance"):
            pg_connect(
                {**spec["database"], "expected_instance": spec["expected_instance"]}
            ).close()
        instance = initialize_postgres(spec["database"])
        spec["expected_instance"] = instance
    with Ledger(spec).transaction():
        pass
    for rid, entry in entries.items():
        root = entry["state_root"]
        pg_marker = root / "postgres-bound.json"
        if ((root / "postgres.json").exists() or pg_marker.exists()) and (
            "sqlite" in spec["database"]
            or (pg_marker.exists() and read_json(pg_marker)["instance"] != instance)
        ):
            raise ValueError(
                "A replicated registry and its pool must share an authoritative PostgreSQL database"
            )
        bound = installed(root)["binding"]
        if (bound["workspace_id"], bound["repository_id"]) != (
            spec["workspace_id"],
            rid,
        ):
            raise ValueError(
                "Pool repository differs from the installed binding: " + rid
            )
        old = root / "pool.json"
        if old.exists() and read_json(old) != spec:
            raise ValueError("Conflicting existing pool enrollment: " + rid)
    ledger = Ledger(spec)
    for rid, entry in entries.items():
        root = entry["state_root"]
        marker = root / "pool.json"
        registry = Registry(
            root,
            {"workspace_id": spec["workspace_id"], "repository_id": rid},
            repository=entry["checkout"],
        )
        with registry.transaction() as ctx:
            previous = ctx.raw("pool-enrollment", "workspace")
            if not previous:
                for run in ctx.records("run"):
                    leases = execution.state(ctx, run["run_id"])["leases"].values()
                    if any(
                        execution.moment(lease["expires_at"])
                        > execution.moment(ctx.now)
                        for lease in leases
                    ):
                        raise ValueError(
                            "Drain active repository leases before enrolling: " + rid
                        )
            if previous and previous["descriptor"] != spec:
                raise ValueError("Workspace already belongs to a different pool")
            ctx.put("pool-enrollment", "workspace", {"version": 1, "descriptor": spec})
            atomic_write(marker, encode(spec))
        ledger.register(rid)
    return {"enrolled": sorted(entries), "workspace_id": spec["workspace_id"]}


class PooledClient:
    def __init__(self, client, token):
        self.client, self.token = client, token

    def __call__(self, method, params, key=None, version=None):
        if method == "work.claim":
            params = {**params, "pool_ticket": self.token}
        return self.client(method, params, key=key, version=version)

    def transfer(self, *args, **kwargs):
        return self.client.transfer(*args, **kwargs)


def once(spec, entries):
    from .worker import run_once

    ledger = Ledger(spec)
    visited: set[str] = set()
    failures: list[dict] = []
    while len(visited) < len(entries):
        reservation, status = ledger.reserve(entries, visited)
        if not reservation:
            return {
                "worked": False,
                "status": status,
                "unavailable_repositories": failures,
            }
        rid, token = reservation
        visited.add(rid)
        entry = entries[rid]
        try:
            client = Client(
                entry["checkout"],
                entry["state_root"],
                token_env=entry.get("token_env", "KIROS_TOKEN"),
            )
            if client.scope != {
                "workspace_id": spec["workspace_id"],
                "repository_id": rid,
            }:
                raise ValueError("Configured client scope mismatch")
            if client.service and (
                not entry.get("token_env") or not os.environ.get(entry["token_env"])
            ):
                raise ValueError(
                    "Hosted pool workers require an explicit credential environment binding"
                )
            result = run_once(
                PooledClient(client, token),
                entry["checkout"],
                entry["runtime"],
                entry.get("argv"),
                entry.get("kinds"),
                mediated=entry.get("mediated", False),
                root=entry["state_root"],
            )
        except (ValueError, RPCError, OSError) as exc:
            # Unknown writes keep their slot until expiry. Other eligible repositories may progress.
            ledger.release(token, only_unbound=True)
            failures.append(
                {"repository_id": rid, "code": getattr(exc, "code", "unavailable")}
            )
            continue
        ledger.release(token)
        if result["worked"]:
            return {
                "worked": True,
                "repository_id": rid,
                "work_id": result.get("work_id"),
                "run_id": result.get("run_id"),
                "status": result.get("status"),
                "unavailable_repositories": failures,
            }
    return {"worked": False, "status": "idle", "unavailable_repositories": failures}


def configure(commands):
    admin = commands.add_parser(
        "material", help="administer retained Git objects on the registry host"
    ).add_subparsers(dest="verb", required=True)
    release = admin.add_parser(
        "release", help="preview or release eligible private run refs"
    )
    release.add_argument("--run", required=True)
    release.add_argument("--apply", action="store_true")
    release.add_argument(
        "--state-root", type=Path, help="authoritative hosted registry state directory"
    )
    parsers = commands.add_parser(
        "pool", help="operate a bounded multi-repository workspace worker pool"
    ).add_subparsers(dest="verb", required=True)
    for verb in ("enroll", "once", "loop", "status", "pause", "cancel", "resume"):
        sub = parsers.add_parser(verb)
        sub.add_argument(
            "--config",
            type=Path,
            required=True,
            help="external pool service configuration",
        )
        if verb == "enroll":
            sub.add_argument(
                "--repository",
                action="append",
                help="enroll only these local authoritative registry hosts",
            )
        if verb == "loop":
            sub.add_argument("--poll-seconds", type=float, default=2)


def run(args):
    spec, entries = load(args.config)
    if args.verb == "enroll":
        chosen = getattr(args, "repository", None)
        if chosen:
            if not set(chosen) <= set(entries):
                raise ValueError("Unknown pool repository selected for enrollment")
            entries = {rid: entries[rid] for rid in chosen}
        result = enroll(spec, entries)
        if spec.get("expected_instance"):
            config = args.config.resolve()
            atomic_write(
                config.with_name(config.name + ".binding.json"),
                encode(
                    {
                        "workspace_id": spec["workspace_id"],
                        "database_instance": spec["expected_instance"],
                    }
                ),
            )
        return result
    if "sqlite" not in spec["database"] and not spec.get("expected_instance"):
        raise ValueError(
            "Install the protected .binding.json from pool enrollment beside this service configuration"
        )
    if args.verb in ("pause", "cancel", "resume", "status"):
        return Ledger(spec).control(args.verb)
    if args.verb == "once":
        return once(spec, entries)
    if args.poll_seconds <= 0:
        raise ValueError("Pool polling interval must be positive")
    done = threading.Event()
    previous = {
        sig: signal.signal(sig, lambda *_: done.set())
        for sig in (signal.SIGINT, signal.SIGTERM)
    }
    try:
        while not done.is_set():
            result = once(spec, entries)
            print(json.dumps(result), flush=True)
            if not result["worked"]:
                done.wait(args.poll_seconds)
    finally:
        for sig, handler in previous.items():
            signal.signal(sig, handler)
    return {"status": "drained"}


def material(args, client):
    from . import git_material
    from .core import Registry
    from .paths import repository

    registry = client.registry
    if args.state_root:
        root = args.state_root.resolve()
        binding = installed(root)["binding"]
        if any(binding[k] != v for k, v in client.scope.items()):
            raise ValueError(
                "Authoritative state root is outside the configured repository scope"
            )
        registry = Registry(root, client.scope, repository=repository())
    if not registry:
        raise ValueError(
            "Run material administration at the registry host with --state-root"
        )
    with registry.transaction() as ctx:
        return git_material.release(ctx, args.run, args.apply)

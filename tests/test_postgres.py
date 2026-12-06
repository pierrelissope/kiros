"""Opt-in real Postgres tests. The suite itself provisions and removes an isolated database."""

import base64
import hashlib
import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from postgres_pool_case import PostgresPoolCases
from postgres_provider_case import PostgresProviderCases

from kiros import administration, setup
from kiros.core import Registry
from kiros.database import BackendError, pg_connect
from kiros.paths import digest, encode


def docker(*args):
    return subprocess.run(
        ["docker", *args], check=True, capture_output=True, text=True, timeout=180
    ).stdout.strip()


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class SelectionTests(unittest.TestCase):
    def test_bad_configuration_does_not_open_sqlite_or_disclose_values(self):
        with tempfile.TemporaryDirectory() as name:
            root = Path(name)
            scope = {"workspace_id": "test", "repository_id": "repo"}
            (root / "postgres.json").write_text(
                json.dumps({"dsn": "forbidden-inline-value"})
            )
            with self.assertRaises(BackendError) as failure:
                Registry(root, scope)
            self.assertNotIn("forbidden-inline-value", str(failure.exception))
            self.assertFalse((root / "registry.sqlite3").exists())
            (root / "postgres.json").write_text(
                json.dumps({"dsn_env": "KIROS_PG_TEST_UNCONFIGURED"})
            )
            for operation, args in (
                (administration.export, ()),
                (administration.restore, (False,)),
            ):
                with self.assertRaisesRegex(BackendError, "native PostgreSQL"):
                    operation(root, root, root / "backup", *args)
            self.assertFalse((root / "backup").exists())
            (root / "postgres.json").unlink()
            (root / "postgres-bound.json").write_text("{}")
            with self.assertRaisesRegex(BackendError, "requires"):
                Registry(root, scope)
            self.assertFalse((root / "registry.sqlite3").exists())


@unittest.skipUnless(
    os.environ.get("KIROS_TEST_POSTGRES") == "1",
    "enable the disposable Docker PostgreSQL suite",
)
class PostgreSQLTests(PostgresProviderCases, PostgresPoolCases, unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = ExitStack()
        cls.addClassCleanup(cls.fixture.close)
        cls.container = "kiros-pg-" + uuid.uuid4().hex[:12]
        # Credentials and all data are generated only for this disposable loopback instance.
        passwd = secrets.token_hex(18)
        with patch.dict(os.environ, {"POSTGRES_PASSWORD": passwd}):
            name = docker(
                "run",
                "-d",
                "--rm",
                "--name",
                cls.container,
                "-p",
                "127.0.0.1::5432",
                "-e",
                "POSTGRES_USER=kiros_fixture",
                "-e",
                "POSTGRES_DB=kiros_fixture",
                "-e",
                "POSTGRES_PASSWORD",
                "--tmpfs",
                "/var/lib/postgresql/data",
                "postgres:16-alpine",
            )
        cls.fixture.callback(docker, "rm", "-f", name)
        port = docker("port", name, "5432/tcp").rsplit(":", 1)[1]
        cls.config = {"dsn_env": "KIROS_PG_TEST_DISPOSABLE"}
        cls.fixture.enter_context(
            patch.dict(
                os.environ,
                {
                    cls.config[
                        "dsn_env"
                    ]: f"postgresql://kiros_fixture:{passwd}@127.0.0.1:{port}/kiros_fixture"
                },
            )
        )
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            try:
                db = pg_connect(cls.config)
                db.close()
                break
            except BackendError:
                time.sleep(0.25)
        else:
            raise RuntimeError(
                "The disposable PostgreSQL fixture did not become ready."
            )

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name)
        self.scope = {
            "workspace_id": "fixture-" + uuid.uuid4().hex,
            "repository_id": "reports",
        }
        self.root = self.directory / "service"
        self.root.mkdir()
        (self.root / "postgres.json").write_bytes(encode(self.config))

    def envelope(self, method, params, key=None, version=None, scope=None):
        msg = {
            "version": 2,
            "request_id": uuid.uuid4().hex,
            "scope": scope or self.scope,
            "method": method,
            "params": params,
        }
        if key is not None:
            msg["idempotency_key"] = key
        if version is not None:
            msg["expected_version"] = version
        return msg

    def test_scope_lock_visibility_and_rollback(self):
        reg = Registry(self.root, self.scope)
        other = Registry(self.root, {**self.scope, "repository_id": "other"})
        with reg.transaction() as txn:
            txn.put("internal", "pending", {"sample": "not committed"})
            with other.transaction() as separate:
                self.assertIsNone(separate.find("internal", "pending"))
            with (
                self.assertRaisesRegex(RuntimeError, "injected"),
                other.transaction() as separate,
            ):
                separate.put("internal", "failed", {"sample": "not committed"})
                raise RuntimeError("injected")
        with other.transaction() as separate:
            self.assertIsNone(separate.find("internal", "failed"))
        self.assertFalse((self.root / "registry.sqlite3").exists())
        with self.assertRaisesRegex(BackendError, "native"):
            _ = reg.path

    def test_bootstrap_service_alias_and_independent_concurrent_intake(self):
        service = self.directory / "pg_service.conf"
        from psycopg.conninfo import conninfo_to_dict

        fields = conninfo_to_dict(os.environ[self.config["dsn_env"]])
        service.write_text(
            "[kiros_fixture]\n"
            + "\n".join(f"{k}={v}" for k, v in fields.items())
            + "\n"
        )
        service.chmod(0o600)
        (self.root / "postgres.json").write_bytes(encode({"service": "kiros_fixture"}))
        with patch.dict(os.environ, {"PGSERVICEFILE": str(service)}):
            barrier = threading.Barrier(8)

            def submit(_):
                barrier.wait(timeout=10)
                reg = Registry(self.root, self.scope)
                spec = {
                    "intent": "Deliver the fix",
                    "scope": "Reports",
                    "criteria": [{"id": "c", "description": "Visible."}],
                    "preserve": [],
                    "delivery_ceiling": "patch",
                    "source": {"system": "bot", "event_id": "one"},
                }
                return reg.rpc(
                    self.envelope("objective.submit", {"spec": spec}, "same")
                )["result"]

            with ThreadPoolExecutor(8) as pool:
                results = list(pool.map(submit, range(8)))
            self.assertEqual(len({r["objective_id"] for r in results}), 1)
            reg = Registry(self.root, self.scope)
            self.assertEqual(
                len(reg.rpc(self.envelope("event.list", {}))["result"]["events"]), 1
            )
            snap = reg.rpc(self.envelope("state.list", {}))["result"]
            self.assertEqual(len(snap["items"]), 1)
            viewer = Registry(
                self.root, self.scope, "viewer", {"objective.read", "event.read"}
            )
            denial = viewer.rpc(
                self.envelope("event.list", {"after": snap["snapshot_cursor"]})
            )
            self.assertEqual(denial["error"]["code"], "cursor_expired")

    def test_concurrent_replicas_share_snapshots_and_prune_one_reader(self):
        from kiros import registry_views

        replicas = [Registry(self.root, self.scope) for _ in range(4)]
        barrier = threading.Barrier(len(replicas))

        def page(index):
            barrier.wait(timeout=10)
            return replicas[index].rpc(
                self.envelope("state.list", {"limit": index + 1})
            )["result"]["snapshot_cursor"]

        with ThreadPoolExecutor(len(replicas)) as pool:
            tokens = list(pool.map(page, range(len(replicas))))
        self.assertEqual(len(set(tokens)), 1)
        actor = Registry(self.root, self.scope, "second", {"state.read", "event.read"})
        theirs = actor.rpc(self.envelope("state.list", {}))["result"]["snapshot_cursor"]
        with patch.object(registry_views, "MAX_SNAPSHOTS", 2):
            for value in ("run", "evidence", "artifact"):
                self.assertIn(
                    "result",
                    replicas[0].rpc(self.envelope("state.list", {"resource": value})),
                )
            old = replicas[1].rpc(
                self.envelope("state.list", {"snapshot_cursor": tokens[0]})
            )
            self.assertEqual(old["error"]["code"], "cursor_expired")
            self.assertEqual(
                actor.rpc(self.envelope("event.list", {"after": theirs}))["result"][
                    "events"
                ],
                [],
            )

    def test_retention_uses_database_clock_and_revocation_invalidates_reader_cursor(
        self,
    ):
        from kiros import artifacts

        reg = Registry(self.root, self.scope)
        rid = "retired-run"
        aid = "private-artifact"
        payload = b"staged evidence bytes"
        reader = Registry(
            self.root,
            self.scope,
            "reader",
            {"artifact.read", "state.read", "event.read"},
        )
        cursor = reader.rpc(self.envelope("state.list", {}))["result"][
            "snapshot_cursor"
        ]
        with (
            patch(
                "kiros.core.utc_now", side_effect=AssertionError("replica clock used")
            ),
            reg.transaction() as txn,
        ):
            art = {
                "run_id": rid,
                "artifact_id": aid,
                "version": 1,
                "state": "ready",
                "label": "Evidence",
                "sha256": digest(payload),
                "bytes": len(payload),
                "media_type": "text/plain",
                "expires_at": "2000-01-01T00:00:00Z",
            }
            txn.put("artifact", aid, art, "artifact.ready")
            artifacts._save_bytes(txn, aid, payload)
            txn.restrict("artifact", aid, ["reader", "local-owner"])
            txn.restrict("artifact", aid, ["local-owner"])
            self.assertEqual(
                artifacts.collect(txn),
                {
                    "expired_artifacts": 1,
                    "expired_uploads": 0,
                    "bytes_removed": len(payload),
                },
            )
            self.assertIsNone(artifacts._bytes(txn, aid))
            self.assertEqual(txn.get("artifact", aid)["state"], "expired")
        denied = reader.rpc(self.envelope("artifact.get", {"artifact_id": aid}))
        self.assertEqual(denied["error"]["code"], "not_found")
        expired = reader.rpc(self.envelope("event.list", {"after": cursor}))
        self.assertEqual(expired["error"]["code"], "cursor_expired")

    def test_native_dump_restores_registry_identity_and_records(self):
        from psycopg.conninfo import make_conninfo

        reg = Registry(self.root, self.scope)
        with reg.transaction() as txn:
            txn.put("internal", "restore-probe", {"saved": True})
        restored_db = "restore_" + uuid.uuid4().hex[:12]
        archive = "/tmp/" + restored_db + ".dump"

        def execute(*args):
            return docker("exec", self.container, *args)

        execute(
            "pg_dump",
            "--username=kiros_fixture",
            "--dbname=kiros_fixture",
            "--schema=kiros_v2",
            "--format=custom",
            "--file=" + archive,
        )
        execute("createdb", "--username=kiros_fixture", restored_db)
        execute(
            "pg_restore",
            "--username=kiros_fixture",
            "--dbname=" + restored_db,
            "--exit-on-error",
            "--single-transaction",
            archive,
        )
        variable = self.config["dsn_env"]
        with (
            patch.dict(
                os.environ,
                {variable: make_conninfo(os.environ[variable], dbname=restored_db)},
            ),
            Registry(self.root, self.scope).transaction() as txn,
        ):
            self.assertEqual(txn.get("internal", "restore-probe"), {"saved": True})
        # The same protected root refuses a newly initialized, unrelated database.
        fresh_db = "empty_" + uuid.uuid4().hex[:12]
        execute("createdb", "--username=kiros_fixture", fresh_db)
        with (
            patch.dict(
                os.environ,
                {variable: make_conninfo(os.environ[variable], dbname=fresh_db)},
            ),
            self.assertRaisesRegex(BackendError, "differs from"),
        ):
            Registry(self.root, self.scope)
        with (
            patch.dict(
                os.environ,
                {variable: make_conninfo(os.environ[variable], dbname=fresh_db)},
            ),
            self.assertRaisesRegex(BackendError, "differs from"),
            reg.transaction(),
        ):
            self.fail("An existing registry should fence a switched connection.")
        self.assertEqual(
            execute(
                "psql",
                "-At",
                "--username=kiros_fixture",
                "--dbname=" + fresh_db,
                "-c",
                "SELECT count(*) FROM pg_namespace WHERE nspname='kiros_v2'",
            ),
            "0",
        )

    def test_two_host_processes_publish_one_controlled_release(self):
        from kiros import profile as profiles
        from kiros.discovery import detect

        repo = self.directory / "reports"
        repo.mkdir()

        def git(*args):
            return subprocess.check_output(
                [
                    "git",
                    "-c",
                    "user.name=Kiros Fixture",
                    "-c",
                    "user.email=fixture@example.invalid",
                    "-c",
                    "commit.gpgsign=false",
                    "-C",
                    str(repo),
                    *args,
                ],
                text=True,
            ).strip()

        git("init", "-qb", "main")
        (repo / "report.txt").write_text("before\n")
        git("add", "report.txt")
        git("commit", "-qm", "reference")
        base = git("rev-parse", "HEAD")
        git("checkout", "-qb", "prepared-candidate")
        (repo / "report.txt").write_text("after\n")
        git("commit", "-qam", "candidate")
        candidate = git("rev-parse", "HEAD")
        git("checkout", "-q", "main")
        profile = profiles.defaults(repo, detect(repo))
        profile.update(
            runtimes=["command"],
            default_runtime="command",
            delivery_ceiling="deploy",
            allowed_actions=["patch", "deploy"],
        )
        token = secrets.token_hex(18)
        endpoints = []

        def send(endpoint, message):
            req = Request(
                endpoint + "/v2/rpc",
                data=encode(message),
                method="POST",
                headers={
                    "Authorization": "Bearer " + token,
                    "Content-Type": "application/json",
                },
            )
            try:
                response = urlopen(req, timeout=15)
            except HTTPError as error:
                response = error
            with response:
                return json.load(response)

        def call(replica, method, params, key=None, version=None):
            response = send(
                endpoints[replica], self.envelope(method, params, key, version)
            )
            self.assertNotIn("error", response, response)
            return response["result"]

        for i in range(2):
            target = self.directory / ("node-" + str(i))
            plan = setup.plan(repo, target, {**self.scope, "profile": profile})
            setup.apply(repo, target, plan["plan"])
            (target / "postgres.json").write_bytes(encode(self.config))
            (target / "providers.json").write_bytes(
                encode({"environments": ["canary"]})
            )
            port = free_port()
            origin = f"http://127.0.0.1:{port}"
            config = self.directory / f"host-{i}.json"
            config.write_bytes(
                encode(
                    {
                        "public_origin": origin,
                        "repositories": [
                            {
                                **self.scope,
                                "repository": str(repo),
                                "state_root": str(target),
                            }
                        ],
                        "principals": [
                            {
                                "id": "fixture-publisher",
                                "token_sha256": hashlib.sha256(
                                    token.encode()
                                ).hexdigest(),
                                "grants": [{**self.scope, "capabilities": ["*"]}],
                            }
                        ],
                    }
                )
            )
            process = subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "kiros",
                    "serve",
                    "--config",
                    str(config),
                    "--listen",
                    "127.0.0.1",
                    "--port",
                    str(port),
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            self.addCleanup(self.stop_process, process)
            endpoints.append(origin)
            deadline = time.monotonic() + 15
            while time.monotonic() < deadline:
                try:
                    if "result" in send(origin, self.envelope("contract.describe", {})):
                        break
                except (URLError, OSError):
                    pass
                self.assertIsNone(process.poll(), "Hosted replica exited")
                time.sleep(0.1)
            else:
                self.fail("Hosted fixture did not become ready.")

        obj = call(
            0,
            "objective.submit",
            {
                "spec": {
                    "intent": "Publish the fixture release",
                    "scope": "Controlled canary",
                    "criteria": [
                        {
                            "id": "trace",
                            "description": "Optional smoke observation",
                            "required": False,
                        }
                    ],
                    "preserve": [],
                    "delivery_ceiling": "deploy",
                }
            },
            "submit",
        )
        target = {"kind": "environment", "id": "canary"}
        run = call(
            1,
            "run.start",
            {
                "objective_id": obj["objective_id"],
                "objective_revision": 1,
                "mode": "implement",
                "delivery_ceiling": "deploy",
                "target": target,
                "runtime": "command",
                "limits": {"cost_limit_microusd": None},
            },
            "start",
            obj["version"],
        )
        rid = run["run_id"]
        claimed = call(
            0,
            "work.claim",
            {
                "kinds": ["implement"],
                "capabilities": ["git.worktree", "runtime:command"],
            },
            "claim",
        )
        self.assertIsNotNone(claimed["work"], claimed)
        lease = {
            k: claimed["work"]["lease"][k]
            for k in ("work_id", "lease_id", "generation")
        }
        current = call(1, "run.get", {"run_id": rid})
        published = call(
            1,
            "run.candidate",
            {"run_id": rid, "candidate": candidate, "lease": lease},
            "candidate",
            current["version"],
        )
        body = b"immutable canary release"
        stored = call(
            0,
            "artifact.put",
            {
                "run_id": rid,
                "label": "Release",
                "sha256": digest(body),
                "bytes": len(body),
                "media_type": "application/octet-stream",
                "data_base64": base64.b64encode(body).decode(),
            },
            "release",
        )
        self.assertEqual(
            call(1, "artifact.get", {"artifact_id": stored["artifact_id"]})["sha256"],
            digest(body),
        )
        subject = {
            "objective_id": obj["objective_id"],
            "objective_revision": 1,
            "run_id": rid,
            "base": base,
            "candidate": candidate,
            "pins": published["pins"],
        }
        binding = {
            "subject": subject,
            "action": "deploy",
            "target": target,
            "evidence_ids": [],
            "policy_digest": subject["pins"]["policy_digest"],
            "from_deployment_id": None,
            "release_digest": digest(body),
        }
        preview = call(0, "delivery.evaluate", {"binding": binding, "decision_ids": []})
        self.assertTrue(preview["eligible"], preview)
        barrier = threading.Barrier(2)

        def reserve(i):
            barrier.wait(timeout=5)
            return call(
                i,
                "delivery.request",
                {"binding": preview["binding"], "decision_ids": []},
                "reserve",
                preview["run_version"],
            )

        with ThreadPoolExecutor(2) as pool:
            deliveries = list(pool.map(reserve, range(2)))
        self.assertEqual(deliveries[0]["delivery_id"], deliveries[1]["delivery_id"])
        did = deliveries[0]["delivery_id"]
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            delivered = call(0, "delivery.get", {"delivery_id": did})
            if delivered["state"] in {"succeeded", "failed", "cancelled"}:
                break
            time.sleep(0.2)
        self.assertEqual(delivered["state"], "succeeded", delivered)
        self.assertEqual(
            call(1, "delivery.get", {"delivery_id": did})["receipt"],
            delivered["receipt"],
        )
        db = pg_connect(self.config)
        try:
            self.assertEqual(
                db.execute(
                    "SELECT COUNT(*) FROM effect_log WHERE scope=? AND effect=?",
                    (json.dumps(self.scope, sort_keys=True), did),
                ).fetchone()[0],
                1,
            )
            self.assertEqual(
                db.execute(
                    "SELECT body FROM release_artifacts WHERE scope=? AND digest=?",
                    (json.dumps(self.scope, sort_keys=True), digest(body)),
                ).fetchone()[0],
                body,
            )
            self.assertEqual(
                db.execute(
                    "SELECT COUNT(*) FROM effects WHERE workspace_id=? AND repository_id=?",
                    (self.scope["workspace_id"], self.scope["repository_id"]),
                ).fetchone()[0],
                1,
            )
        finally:
            db.close()
        for i in range(2):
            root = self.directory / ("node-" + str(i))
            self.assertFalse((root / "registry.sqlite3").exists())
            self.assertFalse((root / "provider-effects.sqlite3").exists())
        with self.assertRaisesRegex(BackendError, "native"):
            administration.export(
                repo, self.directory / "node-0", self.directory / "snapshot.zip"
            )

    @staticmethod
    def stop_process(process):
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)

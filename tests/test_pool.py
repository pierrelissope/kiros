import concurrent.futures
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

from kiros import pool, setup
from kiros.core import RPCError
from kiros.paths import DATA, encode, state_root
from kiros.transport import Client


def git(repo, *args):
    return subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, check=True, text=True
    ).stdout.strip()


class MultiRepositoryPool(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.directory = Path(tmp.name)
        env = patch.dict(os.environ, {"KIROS_HOME": str(self.directory / "home")})
        env.start()
        self.addCleanup(env.stop)
        fixture = DATA / "examples/pack"
        entries = []
        self.clients = {}
        self.profile = json.loads((fixture / "profile.json").read_bytes())
        self.profile["limits"]["cost_limit_microusd"] = None
        for rid in "abc":
            repo = self.directory / rid
            shutil.copytree(fixture / "fixture", repo)
            shutil.copytree(fixture / "packs", repo / ".kiros/packs")
            shutil.copy2(fixture / "packs.lock.json", repo / ".kiros/packs.lock.json")
            (repo / ".kiros/profile.json").write_bytes(encode(self.profile))
            git(repo, "init", "-b", "main")
            git(repo, "config", "user.name", "Pool")
            git(repo, "config", "user.email", "pool@test.invalid")
            git(repo, "add", ".")
            git(repo, "commit", "-qm", "baseline")
            root = state_root(repo)
            plan = setup.plan(
                repo,
                root,
                {
                    "workspace_id": "workspace",
                    "repository_id": rid,
                    "profile": self.profile,
                },
                adopt=True,
            )
            setup.apply(repo, root, plan["plan"])
            self.clients[rid] = Client(repo, root)
            entries.append(
                {
                    "repository_id": rid,
                    "checkout": str(repo),
                    "runtime": "codex",
                    "kinds": ["implement"],
                    "argv": [
                        sys.executable,
                        "-c",
                        "from pathlib import Path;p=Path('report.py');p.write_text(p.read_text().replace('str(count)','count'))",
                    ],
                }
            )
        self.file = self.directory / "pool.json"
        self.file.write_bytes(
            encode(
                {
                    "version": 1,
                    "workspace_id": "workspace",
                    "capacity": 1,
                    "database": {"sqlite": str(self.directory / "scheduler.sqlite")},
                    "repositories": entries,
                }
            )
        )
        self.spec, self.entries = pool.load(self.file)

    def start(self, rid):
        client = self.clients[rid]
        obj = client(
            "objective.submit",
            {
                "spec": {
                    "intent": "Fix CLI type",
                    "scope": "reports",
                    "criteria": [
                        {
                            "id": "cli-contract",
                            "description": "An integer count and stable text",
                        }
                    ],
                    "preserve": [],
                    "delivery_ceiling": "patch",
                }
            },
            key=uuid.uuid4().hex,
        )
        return client(
            "run.start",
            {
                "objective_id": obj["objective_id"],
                "objective_revision": 1,
                "mode": "implement",
                "target": {"kind": "branch", "id": "main"},
                "delivery_ceiling": "patch",
                "limits": {"cost_limit_microusd": None},
            },
            key=uuid.uuid4().hex,
            version=obj["version"],
        )

    def test_round_robin_skips_paused_repo_and_survives_scheduler_restart(self):
        ledger = pool.Ledger(self.spec)
        pool.enroll(self.spec, {"a": self.entries["a"]})
        self.assertEqual(
            ledger.reserve(self.entries, set()), (None, "enrollment_incomplete")
        )
        pool.enroll(self.spec, self.entries)
        self.start("a")
        self.start("a")
        waiting = self.start("b")
        self.clients["b"](
            "run.pause",
            {"run_id": waiting["run_id"], "reason": "Maintenance"},
            key="pause",
            version=waiting["version"],
        )
        c = self.start("c")
        first = pool.once(*pool.load(self.file))
        second = pool.once(*pool.load(self.file))
        self.assertEqual([first["repository_id"], second["repository_id"]], ["a", "c"])
        self.assertEqual(second["status"], "completed", second)
        self.assertEqual(
            self.clients["c"]("run.get", {"run_id": c["run_id"]})["state"], "completed"
        )
        audit = pool.Ledger(self.spec).control("status")
        self.assertEqual(audit["slots"], [])
        reserved = [
            e["repository_id"]
            for e in reversed(audit["recent_events"])
            if e["action"] == "reserved"
        ]
        self.assertCountEqual(reserved, ["a", "b", "c"])
        self.assertIn("released", {e["action"] for e in audit["recent_events"]})

    def test_two_dispatchers_share_one_slot_and_fence_expired_tickets(self):
        pool.enroll(self.spec, self.entries)
        r = self.start("a")
        barrier = threading.Barrier(2)

        def reserve():
            barrier.wait(timeout=10)
            return pool.Ledger(self.spec).reserve(self.entries, set())

        with concurrent.futures.ThreadPoolExecutor(2) as workers:
            calls = [workers.submit(reserve) for _ in range(2)]
            results = [f.result(timeout=15) for f in calls]
        self.assertCountEqual(
            [status for _, status in results], ["reserved", "at_capacity"]
        )
        rid, token = next(res for res, status in results if res)
        self.assertEqual(rid, "a")
        params = {"kinds": ["implement"], "capabilities": ["runtime:codex"]}
        # Replicas consult the durable enrollment even when a host-local marker is missing.
        (self.entries["a"]["state_root"] / "pool.json").unlink()
        with self.assertRaises(RPCError) as direct:
            self.clients["a"]("work.claim", params, key="direct")
        self.assertEqual(direct.exception.code, "policy_denied")
        with self.assertRaises(RPCError):
            self.clients["b"](
                "work.claim", {**params, "pool_ticket": token}, key="wrong-repo"
            )
        claim = self.clients["a"](
            "work.claim", {**params, "pool_ticket": token}, key="authorized"
        )["work"]
        self.assertEqual(claim["run_id"], r["run_id"])
        ledger = pool.Ledger(self.spec)
        status = ledger.control("pause")
        self.assertEqual(ledger.reserve(self.entries, set()), (None, "paused"))
        self.assertNotIn(token, json.dumps(status))
        proof = {k: claim["lease"][k] for k in ("work_id", "generation", "lease_id")}
        self.clients["a"]("work.renew", {"lease": proof}, key="draining")
        ledger.control("cancel")
        with self.assertRaises(RPCError) as revoked:
            self.clients["a"]("work.renew", {"lease": proof}, key="revoked")
        self.assertEqual(revoked.exception.code, "lease_lost")
        ledger.control("resume")
        self.assertEqual(ledger.reserve(self.entries, set()), (None, "at_capacity"))
        # Simulate the old host disappearing after claim; advance only the test ledger's deadline.
        with sqlite3.connect(self.spec["database"]["sqlite"]) as db:
            db.execute(
                "UPDATE pool_slot SET expires=0 WHERE workspace=?", ("workspace",)
            )
        replacement, status = pool.Ledger(self.spec).reserve(self.entries, set())
        self.assertEqual((replacement[0], status), ("b", "reserved"))
        with self.assertRaises(RPCError):
            self.clients["a"]("work.renew", {"lease": proof}, key="old-generation")
        self.assertIn(
            "expired", {r["action"] for r in ledger.control("status")["recent_events"]}
        )

    def test_pool_enrollment_refuses_unaccounted_live_work(self):
        self.start("b")
        self.clients["b"](
            "work.claim", {"kinds": ["implement"], "capabilities": []}, key="existing"
        )
        with self.assertRaisesRegex(ValueError, "Drain active"):
            pool.enroll(self.spec, self.entries)
        self.assertEqual(
            pool.Ledger(self.spec).reserve(self.entries, set()),
            (None, "enrollment_incomplete"),
        )

    def test_scoped_hosted_clients_recover_from_one_unavailable_repository(self):
        import hashlib

        from kiros import execution, git_material
        from kiros.host import Service

        pinned = self.start("b")
        source = self.entries["b"]["checkout"]
        replacement = git(
            source,
            "commit-tree",
            git(source, "rev-parse", "HEAD^{tree}"),
            "-m",
            "New unrelated main",
        )
        git(source, "update-ref", "refs/heads/main", replacement)
        git(source, "reflog", "expire", "--expire=now", "--all")
        git(source, "gc", "--prune=now")
        registry = self.clients["b"].registry
        assert registry is not None
        with registry.transaction() as ctx:
            self.assertNotIn(
                "baseline_artifact", execution.state(ctx, pinned["run_id"])
            )
        entries = self.entries
        for rid in entries:
            entries[rid]["principal"] = "agent-" + rid
        pool.enroll(self.spec, entries)
        raw_tokens = {rid: "pool-fixture-" + rid for rid in entries}
        configuration = {
            "public_origin": "http://127.0.0.1",
            "repositories": [
                {
                    "workspace_id": "workspace",
                    "repository_id": rid,
                    "repository": str(entry["checkout"]),
                    "state_root": str(entry["state_root"]),
                }
                for rid, entry in entries.items()
            ],
            "principals": [
                {
                    "id": "agent-" + rid,
                    "token_sha256": hashlib.sha256(token.encode()).hexdigest(),
                    "grants": [
                        {
                            "workspace_id": "workspace",
                            "repository_id": rid,
                            "capabilities": ["*"],
                        }
                    ],
                }
                for rid, token in raw_tokens.items()
            ],
        }
        config = self.directory / "host.json"
        config.write_bytes(encode(configuration))
        service = Service(config)
        server = service.serve("127.0.0.1", 0)
        self.addCleanup(server.server_close)
        service.origin = f"http://127.0.0.1:{server.server_port}"
        thread = threading.Thread(target=service.run, args=(server,), daemon=True)
        thread.start()
        self.addCleanup(server.shutdown)
        remote = {}
        for rid, entry in entries.items():
            clone = self.directory / ("runner-" + rid)
            git(
                self.directory,
                "clone",
                "-q",
                "--no-local",
                "--single-branch",
                str(entry["checkout"]),
                str(clone),
            )
            root = self.directory / ("explicit-worker-state-" + rid)
            self.assertFalse(state_root(clone).exists())
            if rid == "b":
                self.assertIsNone(git_material.oid(clone, pinned["base"]))
            plan = setup.plan(
                clone,
                root,
                {
                    "workspace_id": "workspace",
                    "repository_id": rid,
                    "state": "hosted",
                    "profile": self.profile,
                    "service_url": service.origin,
                },
                adopt=True,
            )
            setup.apply(clone, root, plan["plan"])
            remote[rid] = {
                **entry,
                "state_root": root,
                "checkout": clone,
                "token_env": "KIROS_POOL_TEST_" + rid,
            }
        env = {entry["token_env"]: raw_tokens[rid] for rid, entry in remote.items()}
        env["KIROS_TOKEN"] = "wrong-ambient-fixture"
        env[remote["a"]["token_env"]] = "wrong-A-fixture"
        with patch.dict(os.environ, env):
            result = pool.once(self.spec, remote)
        self.assertEqual(
            (result["repository_id"], result["status"]), ("b", "completed")
        )
        self.assertEqual(
            result["unavailable_repositories"],
            [{"repository_id": "a", "code": "unauthenticated"}],
        )
        self.assertFalse(any(value in json.dumps(result) for value in env.values()))
        with registry.transaction() as ctx:
            run = ctx.get("run", pinned["run_id"])
            self.assertEqual(
                git(source, "rev-parse", run["candidate"] + "^"), pinned["base"]
            )
            artifact_id = execution.state(ctx, pinned["run_id"])["baseline_artifact"]
            self.assertEqual(
                ctx.get("artifact", artifact_id)["label"], "Admitted Git baseline"
            )

    def test_baseline_survives_force_move_and_gc_until_explicit_eligible_release(self):
        from kiros import git_material

        rid = "c"
        entry = self.entries[rid]
        client = self.clients[rid]
        repo = entry["checkout"]
        assert client.registry is not None
        run = self.start(rid)
        base = run["base"]
        replacement = git(
            repo,
            "commit-tree",
            git(repo, "rev-parse", "HEAD^{tree}"),
            "-m",
            "unrelated replacement",
        )
        git(repo, "update-ref", "refs/heads/main", replacement)
        git(repo, "reflog", "expire", "--expire=now", "--all")
        git(repo, "gc", "--prune=now")
        self.assertEqual(git(repo, "rev-parse", "--verify", base + "^{commit}"), base)
        with client.registry.transaction() as ctx:
            preview = git_material.release(ctx, run["run_id"])
            self.assertFalse(preview["eligible"])
            self.assertTrue(any(ref.endswith("/base") for ref in preview["refs"]))
        client(
            "run.cancel",
            {"run_id": run["run_id"], "reason": "Abandon"},
            key="cancel",
            version=run["version"],
        )
        with client.registry.transaction() as ctx:
            self.assertFalse(git_material.release(ctx, run["run_id"])["eligible"])
            ctx.now = "2099-01-01T00:00:00Z"
            ctx.put(
                "delivery",
                "reconcile",
                {
                    "version": 1,
                    "state": "reconciling",
                    "binding": {"subject": {"run_id": run["run_id"]}},
                },
            )
            self.assertFalse(git_material.release(ctx, run["run_id"])["eligible"])
            ctx.put(
                "delivery",
                "reconcile",
                {
                    "version": 2,
                    "state": "cancelled",
                    "binding": {"subject": {"run_id": run["run_id"]}},
                },
            )
            released = git_material.release(ctx, run["run_id"], True)
            self.assertTrue(released["released"])
            self.assertEqual(git_material.release(ctx, run["run_id"], True)["refs"], [])
        git(repo, "reflog", "expire", "--expire=now", "--all")
        git(repo, "gc", "--prune=now")
        self.assertIsNone(git_material.oid(repo, base))
        self.assertEqual(git(repo, "rev-parse", "main"), replacement)

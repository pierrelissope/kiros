import concurrent.futures
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from kiros.core import Registry


class RegistryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.scope = {"workspace_id": "test", "repository_id": "reports"}
        self.registry = Registry(self.root, self.scope)
        self.n = 0

    def request(self, method, params, key=None, version=None):
        self.n += 1
        doc = {
            "version": 2,
            "request_id": str(self.n),
            "scope": self.scope,
            "method": method,
            "params": params,
        }
        if key is not None:
            doc["idempotency_key"] = key
        if version is not None:
            doc["expected_version"] = version
        return doc

    def call(self, method, params, key=None, version=None, registry=None):
        response = (registry or self.registry).rpc(
            self.request(method, params, key, version)
        )
        self.assertNotIn("error", response, response)
        return response["result"]

    def spec(self, title="Repair report filters", **fields):
        return {
            "intent": title,
            "scope": "List view",
            "criteria": [{"id": "restored", "description": "Reports reload."}],
            "preserve": [],
            "delivery_ceiling": "patch",
            **fields,
        }

    def objective(self, title="Repair report filters", **fields):
        return self.call(
            "objective.submit",
            {"spec": self.spec(title, **fields)},
            key="submit-" + title.replace(" ", "-"),
        )

    def test_wire_and_auth_fail_closed(self):
        viewer = Registry(self.root, self.scope, "viewer", ["contract.read"])
        self.assertEqual(
            self.call("contract.describe", {}, registry=viewer)["methods"],
            ["contract.describe"],
        )
        q = self.request("objective.submit", {"spec": self.spec()}, "one")
        self.assertEqual(viewer.rpc(q)["error"]["code"], "forbidden")
        self.assertEqual(
            self.registry.rpc(dict(q, scope={**self.scope, "workspace_id": "another"}))[
                "error"
            ]["code"],
            "forbidden",
        )
        self.assertEqual(
            self.registry.rpc(dict(q, actor="admin"))["error"]["code"],
            "invalid_request",
        )
        self.assertEqual(
            self.registry.rpc({"version": 5})["error"]["code"], "unsupported_version"
        )
        self.assertEqual(self.registry.rpc(None)["error"]["code"], "invalid_request")
        self.assertEqual(
            self.registry.rpc(dict(q, method="unknown.method"))["error"]["code"],
            "unsupported_method",
        )
        denial = Registry(self.root, self.scope, "visitor").rpc(q)
        self.assertEqual(denial["error"]["code"], "forbidden")

    def test_idempotent_intake_recovery_and_stale_amendment(self):
        original = self.spec(source={"system": "chat", "event_id": "thread17"})
        q = self.request("objective.submit", {"spec": original}, "source-delivery")
        first = self.registry.rpc(q)["result"]
        restarted = Registry(self.root, self.scope)
        replay = restarted.rpc(dict(q, request_id="after-crash"))
        self.assertEqual(
            replay,
            {
                "version": 2,
                "request_id": "after-crash",
                "method": "objective.submit",
                "result": first,
            },
        )
        fixed = first["objective_id"]
        self.assertEqual(
            self.call("objective.submit", {"spec": original}, "callback")[
                "objective_id"
            ],
            fixed,
        )
        change = {**original, "intent": "Repair report navigation"}
        conflict = self.registry.rpc(dict(q, params={"spec": change}))
        self.assertEqual(conflict["error"]["code"], "key_reused")
        self.assertEqual(
            self.registry.rpc(dict(q, idempotency_key="new", params={"spec": change}))[
                "error"
            ]["code"],
            "source_conflict",
        )
        params = {"objective_id": fixed, "spec": change}
        self.call("objective.amend", params, "edit", 1)
        self.assertEqual(
            self.registry.rpc(
                self.request("objective.amend", params, "another-edit", 1)
            )["error"]["code"],
            "version_conflict",
        )
        old = self.call(
            "objective.get", {"objective_id": fixed, "objective_revision": 1}
        )
        self.assertEqual(
            (old["version"], old["objective_revision"], old["spec"]), (2, 1, original)
        )
        self.assertEqual(restarted.rpc(q)["result"], first)

    def test_restore_fences_new_and_replayed_writes(self):
        q = self.request("objective.submit", {"spec": self.spec()}, "first")
        doc = self.registry.rpc(q)["result"]
        (self.root / "restore-paused").touch()
        self.assertEqual(self.registry.rpc(q)["error"]["code"], "invalid_state")
        self.assertEqual(
            self.registry.rpc(dict(q, idempotency_key="second"))["error"]["code"],
            "invalid_state",
        )
        self.assertEqual(
            self.call("objective.get", {"objective_id": doc["objective_id"]}), doc
        )

    def test_concurrent_amends_have_one_winner(self):
        obj = self.objective()
        barrier = threading.Barrier(2)
        requests = [
            self.request(
                "objective.amend",
                {"objective_id": obj["objective_id"], "spec": self.spec(title)},
                title,
                1,
            )
            for title in ("one", "two")
        ]

        def send(q):
            barrier.wait(timeout=5)
            return self.registry.rpc(q)

        with concurrent.futures.ThreadPoolExecutor(2) as pool:
            outcomes = list(pool.map(send, requests))
        self.assertEqual(
            sorted(r.get("error", {}).get("code", "success") for r in outcomes),
            ["success", "version_conflict"],
        )
        self.assertEqual(
            self.call("objective.get", {"objective_id": obj["objective_id"]})[
                "version"
            ],
            2,
        )

    def test_snapshot_is_stable_and_tail_includes_intervening_commit(self):
        for name in ("alpha", "beta", "gamma"):
            self.objective(name)
        first = self.call("state.list", {"limit": 1, "resource": "objective"})
        later = self.objective("delta")
        rest = self.call(
            "state.list",
            {"cursor": first["next_cursor"], "limit": 10, "resource": "objective"},
        )
        original_ids = [r["resource_id"] for r in first["items"] + rest["items"]]
        self.assertEqual(len(set(original_ids)), 3)
        self.assertNotIn(later["objective_id"], original_ids)
        feed = self.call("event.list", {"after": first["snapshot_cursor"]})
        self.assertEqual(
            [e["resource_id"] for e in feed["events"]], [later["objective_id"]]
        )
        wrong = self.registry.rpc(
            self.request(
                "state.list", {"resource": "run", "cursor": first["next_cursor"]}
            )
        )
        self.assertEqual(wrong["error"]["code"], "cursor_expired")

    def test_snapshots_share_payload_and_bound_bytes_history_and_reader_scope(self):
        from kiros import registry_views as views

        first = self.objective("first")
        viewer = Registry(self.root, self.scope, "other-reader", {"objective.read"})
        theirs = self.call("objective.list", {}, registry=viewer)["snapshot_cursor"]
        start = self.call("objective.list", {"limit": 1})
        original = start["snapshot_cursor"]
        with patch(
            "kiros.core.Context.records",
            side_effect=AssertionError("reloaded a stable inventory"),
        ):
            for limit in (1, 200, 1, 50):
                self.assertEqual(
                    self.call("objective.list", {"limit": limit})["snapshot_cursor"],
                    original,
                )
        with self.registry.transaction() as ctx:
            size, count = ctx.db.execute(
                "SELECT SUM(length(CAST(items AS BLOB))),COUNT(*) FROM registry_cursors WHERE principal='local-owner'"
            ).fetchone()
            self.assertEqual(count, 1)
        with patch.object(views, "MAX_SNAPSHOT_BYTES", size):
            self.objective("second")
            rejected = self.registry.rpc(self.request("objective.list", {}))
            self.assertEqual(rejected["error"]["code"], "rate_limited")
            page = self.call("objective.list", {"snapshot_cursor": original})
            self.assertEqual(
                [x["objective_id"] for x in page["items"]], [first["objective_id"]]
            )
        with (
            patch.object(views, "MAX_QUERY_SNAPSHOTS", 2),
            patch.object(views, "MAX_SNAPSHOTS", 3),
        ):
            previous = self.call("objective.list", {})["snapshot_cursor"]
            self.objective("third")
            self.call("objective.list", {})
            expired = self.registry.rpc(
                self.request("objective.list", {"snapshot_cursor": original})
            )
            self.assertEqual(expired["error"]["code"], "cursor_expired")
            self.assertEqual(
                len(
                    self.call("objective.list", {"snapshot_cursor": previous})["items"]
                ),
                2,
            )
            for resource in ("objective", "run", "evidence", "artifact", "delivery"):
                self.call("state.list", {"resource": resource})
            with self.registry.transaction() as ctx:
                self.assertEqual(
                    ctx.db.execute(
                        "SELECT COUNT(*) FROM registry_cursors WHERE principal='local-owner'"
                    ).fetchone()[0],
                    3,
                )
        self.assertEqual(
            len(
                self.call(
                    "objective.list", {"snapshot_cursor": theirs}, registry=viewer
                )["items"]
            ),
            1,
        )

        # Snapshot pressure never evicts a write receipt or creates a second objective.
        self.assertEqual(self.objective("first"), first)

    def test_event_cursor_quota_keeps_returned_page_and_snapshot_progress(self):
        from kiros import registry_views as views

        with patch.object(views, "MAX_EVENT_CURSORS", 3):
            for i in range(5):
                self.objective("ord-" + str(i))
            first = self.call("event.list", {"limit": 2})
            second = self.call(
                "event.list", {"limit": 2, "after": first["next_cursor"]}
            )
            last = self.call("event.list", {"limit": 2, "after": second["next_cursor"]})
            self.assertEqual(
                len(first["events"] + second["events"] + last["events"]), 5
            )
            state = self.call("state.list", {"limit": 1})
            replay = self.call("event.list", {"limit": 2})
            for entry in replay["events"]:
                resumed = self.call(
                    "event.list", {"after": entry["cursor"], "limit": 1}
                )
                self.assertTrue(resumed["events"])
            self.objective("tail")
            self.assertEqual(
                len(
                    self.call("event.list", {"after": state["snapshot_cursor"]})[
                        "events"
                    ]
                ),
                1,
            )
            with self.registry.transaction() as ctx:
                self.assertLessEqual(
                    ctx.db.execute(
                        "SELECT COUNT(*) FROM registry_cursors WHERE method='event.list'"
                    ).fetchone()[0],
                    3,
                )

    def test_event_page_and_wait_release_the_transaction(self):
        for name in ("a", "b", "c"):
            self.objective(name)
        first = self.call("event.list", {"limit": 1})
        self.assertTrue(first["has_more"])
        second = self.call("event.list", {"after": first["next_cursor"]})
        self.assertEqual(len(second["events"]), 2)
        q = self.request(
            "event.list", {"after": second["next_cursor"], "wait_ms": 2000}
        )
        with concurrent.futures.ThreadPoolExecutor(1) as pool:
            waiting = pool.submit(self.registry.rpc, q)
            time.sleep(0.1)
            final = self.objective("wake")
            feed = waiting.result(timeout=3)["result"]
        self.assertEqual(feed["events"][0]["resource_id"], final["objective_id"])

    def test_private_source_revocation_invalidates_receipt_snapshot_and_event(self):
        actor = Registry(
            self.root,
            self.scope,
            "private-bot",
            {
                "objective.write",
                "objective.read",
                "state.read",
                "event.read",
                "source:chat",
            },
        )
        params = {
            "spec": self.spec(source={"system": "chat", "event_id": "secret-event"})
        }
        with self.registry.transaction() as ctx:
            ctx.put("source_binding", "chat", {"principals": ["private-bot"]})
        q = self.request("objective.submit", params, "private-intake")
        obj = actor.rpc(q)["result"]
        snap = self.call("state.list", {}, registry=actor)
        outsider = Registry(
            self.root,
            self.scope,
            "outsider",
            {"objective.read", "state.read", "event.read"},
        )
        self.assertFalse(self.call("event.list", {}, registry=outsider)["events"])
        self.assertFalse(self.call("state.list", {}, registry=outsider)["items"])
        with self.registry.transaction() as ctx:
            ctx.put("source_binding", "chat", {"principals": ["new-bot"]})
        self.assertEqual(actor.rpc(q)["error"]["code"], "forbidden")
        self.assertEqual(
            actor.rpc(self.request("event.list", {"after": snap["snapshot_cursor"]}))[
                "error"
            ]["code"],
            "cursor_expired",
        )
        self.assertEqual(
            actor.rpc(
                self.request("objective.get", {"objective_id": obj["objective_id"]})
            )["error"]["code"],
            "not_found",
        )

    def test_invalid_criteria_and_dependencies_do_not_persist(self):
        criteria = [
            {"id": "x", "description": "first"},
            {"id": "x", "description": "second"},
        ]
        q = self.request(
            "objective.submit", {"spec": self.spec(criteria=criteria)}, "bad"
        )
        self.assertEqual(self.registry.rpc(q)["error"]["code"], "invalid_request")
        parent = self.objective("parent")
        child = self.objective("child", depends_on=[parent["objective_id"]])
        p = {
            "objective_id": parent["objective_id"],
            "spec": self.spec("parent", depends_on=[child["objective_id"]]),
        }
        self.assertEqual(
            self.registry.rpc(self.request("objective.amend", p, "cycle", 1))["error"][
                "code"
            ],
            "invalid_state",
        )
        self.assertEqual(len(self.call("objective.list", {})["items"]), 2)

    def make_run(self, rid, created_at="2026-01-01T10:00:00Z"):
        obj = self.objective("For " + rid)
        with self.registry.transaction() as ctx:
            ctx.put(
                "run",
                rid,
                {
                    "run_id": rid,
                    "version": 1,
                    "objective_id": obj["objective_id"],
                    "created_at": created_at,
                },
            )

    def test_friction_audience_archive_and_opportunity_denominator(self):
        self.make_run("r1")
        self.make_run("r2")
        fields = {
            "cause": "missing-replay",
            "cohort": "sha256:" + "a" * 64,
            "audience": "repository",
        }
        for r in ("r1", "r2"):
            self.call(
                "friction.observe",
                {
                    **fields,
                    "run_id": r,
                    "eligible": True,
                    "observation": "Used replay.",
                },
                r,
            )
        doc = self.call(
            "friction.record",
            {
                **fields,
                "run_id": "r1",
                "impact": "high",
                "observation": "Replay missing.",
            },
            "report",
        )
        self.call(
            "friction.archive",
            {"friction_id": doc["friction_id"], "archived": True, "reason": "Queued."},
            "archive",
            1,
        )
        self.assertFalse(self.call("friction.list", {})["items"])
        group = self.call("friction.groups", {})["items"][0]
        self.assertEqual(
            (
                group["reports"],
                group["affected_eligible_runs"],
                group["observed_eligible_runs"],
                group["coverage"],
            ),
            (1, 1, 2, "complete"),
        )
        private = self.call(
            "friction.record",
            {
                **fields,
                "run_id": "r1",
                "audience": "personal",
                "impact": "low",
                "observation": "Private.",
            },
            "personal",
        )
        reader = Registry(
            self.root, self.scope, "other-reader", {"friction.read", "event.read"}
        )
        self.assertEqual(
            reader.rpc(
                self.request("friction.get", {"friction_id": private["friction_id"]})
            )["error"]["code"],
            "not_found",
        )
        feed = self.call("event.list", {}, registry=reader)
        self.assertNotIn(
            private["friction_id"], [e["resource_id"] for e in feed["events"]]
        )

    def test_amend_supersedes_approval_and_reconciles_in_flight_delivery(self):
        obj = self.objective()
        oid = obj["objective_id"]
        binding = {
            "subject": {"objective_id": oid, "objective_revision": 1, "run_id": "r17"}
        }
        with self.registry.transaction() as ctx:
            ctx.put("run", "r17", {"run_id": "r17", "objective_id": oid, "version": 1})
            ctx.put(
                "decision",
                "d17",
                {"state": "approved", "version": 2, "binding": binding},
            )
            for did, state, effect_state in (
                ("reserved", "requested", "pending"),
                ("sent", "executing", "issuing"),
            ):
                ctx.put(
                    "delivery", did, {"state": state, "version": 2, "binding": binding}
                )
                ctx.db.execute(
                    "INSERT INTO effects(workspace_id,repository_id,effect_id,delivery_id,operation_identity,state) VALUES(?,?,?,?,?,?)",
                    (*ctx.key, did, did, did, effect_state),
                )
        self.call(
            "objective.amend",
            {"objective_id": oid, "spec": self.spec("New scope")},
            "amend",
            1,
        )
        with self.registry.transaction() as ctx:
            self.assertEqual(ctx.get("decision", "d17")["state"], "superseded")
            self.assertEqual(ctx.get("delivery", "reserved")["state"], "cancelled")
            self.assertEqual(ctx.get("delivery", "sent")["state"], "reconciling")
            self.assertEqual(
                dict(ctx.db.execute("SELECT delivery_id,state FROM effects")),
                {"reserved": "cancelled", "sent": "reconciling"},
            )

    def test_friction_confirmation_requires_later_observed_improvement(self):
        self.make_run("old")
        identity = self.call(
            "friction.record",
            {
                "run_id": "old",
                "cause": "replay",
                "cohort": "sha256:" + "a" * 64,
                "audience": "repository",
                "impact": "high",
                "observation": "Could not replay.",
            },
            "obs",
        )["friction_id"]
        improvement = self.objective("Fix replay")["objective_id"]
        resolve = {
            "friction_id": identity,
            "improvement_objective_id": improvement,
            "followup_evidence_ids": [],
            "state": "addressed",
        }
        self.call("friction.resolve", resolve, "address", 1)
        self.make_run("new", "2040-01-01T10:00:00Z")
        with self.registry.transaction() as ctx:
            for run_id in ("old", "new"):
                ctx.put(
                    "evidence",
                    run_id,
                    {"subject": {"run_id": run_id}, "check": {"verdict": "pass"}},
                )
        for run_id in ("old", "new"):
            confirm = dict(resolve, state="confirmed", followup_evidence_ids=[run_id])
            self.assertEqual(
                self.registry.rpc(
                    self.request("friction.resolve", confirm, "check-" + run_id, 2)
                )["error"]["code"],
                "invalid_state",
            )
        self.call(
            "friction.observe",
            {
                "run_id": "new",
                "cause": "replay",
                "cohort": "sha256:" + "a" * 64,
                "audience": "repository",
                "eligible": True,
                "observation": "Exercised replay.",
            },
            "opportunity",
        )
        result = self.call(
            "friction.resolve",
            dict(resolve, state="confirmed", followup_evidence_ids=["new"]),
            "confirm",
            2,
        )
        self.assertEqual(result["state"], "confirmed")

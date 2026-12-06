import json
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import test_delivery
import test_github_ci

from kiros import delivery, evidence, execution, operations, providers
from kiros.host import Service


class DraftStartCrashTest(unittest.TestCase):
    def setUp(self):
        self.draft = test_github_ci.DraftRecoveryTest()
        self.draft.setUp()
        self.addCleanup(self.draft.doCleanups)
        with self.draft.fixture.reg.transaction() as ctx:
            self.plan = delivery.prepare_dispatch(ctx, self.draft.did)
        self.assertIsNone(providers.draft_phase(self.plan))

    def test_crash_after_authorization_before_first_provider_call(self):
        for _ in range(4):
            observed = self.draft.tick()
        self.assertEqual(observed["state"], "succeeded")
        self.assertEqual(len(self.draft.posts), 1)

    def test_cancel_before_first_provider_call_fences_the_old_plan(self):
        f = self.draft.fixture
        f.call(
            "delivery.cancel",
            {"delivery_id": self.draft.did, "reason": "stop"},
            version=2,
        )
        self.assertEqual(self.draft.tick()["state"], "cancelled")
        with (
            patch.object(providers, "_gh", side_effect=self.draft.gh),
            patch.object(providers, "git", side_effect=self.draft.git),
        ):
            providers.perform(self.plan)
        self.assertIsNone(self.draft.ref)
        self.assertFalse(self.draft.posts)


class MergeRecoveryTest(unittest.TestCase):
    def setUp(self):
        self.f = f = test_delivery.DeliveryTest()
        f.setUp()
        self.addCleanup(f.doCleanups)
        target = {"kind": "branch", "id": "main"}
        (f.root / "providers.json").write_text(
            json.dumps(
                {
                    "github": {
                        "repository": "team/fixture",
                        "branches": ["main"],
                        "guarded_merge": {"main": "kiros"},
                    }
                }
            )
        )
        f.profile["allowed_actions"].append("merge")
        f.install()
        f.subject["pins"] = f.pins
        with f.reg.transaction() as ctx:
            r = ctx.get("run", "r")
            ctx.put(
                "run",
                "r",
                dict(r, target=target, delivery_ceiling="merge", pins=f.pins),
            )
            state = execution.state(ctx, "r")
            state["inputs"] = f.inputs
            execution.store(ctx, "r", state)
            o = ctx.get("objective", "o")
            o["spec"]["delivery_ceiling"] = "merge"
            ctx.put("objective", "o", o)
        check = {
            "check_id": "contract",
            "definition_digest": evidence.definition_digest(f.profile, "contract"),
            "criterion_id": "fix",
            "expected": "integer",
            "observed": "integer",
            "verdict": "pass",
            "baseline": "red",
            "coverage": "preserved",
            "replay": "make verify",
            "environment": "isolated",
            "artifact_ids": [],
        }
        f.call("evidence.record", {"subject": f.subject, "check": check}, "ci")
        b = dict(
            f.binding, action="merge", target=target, expected_target_revision=f.base
        )
        gate = f.call("delivery.evaluate", {"binding": b, "decision_ids": []})
        self.assertTrue(gate["eligible"], gate)
        self.did = f.call(
            "delivery.request",
            {"binding": gate["binding"], "decision_ids": []},
            version=gate["run_version"],
        )["delivery_id"]
        with f.reg.transaction() as ctx:
            self.original = delivery.prepare_dispatch(ctx, self.did)
        self.pr = {
            "id": 3,
            "number": 2,
            "head": {"sha": f.candidate, "repo": {"full_name": "team/fixture"}},
            "base": {"ref": "main"},
            "body": f"<!-- kiros:{self.original['scope_key']}:{f.candidate} -->",
            "merged": False,
            "draft": False,
            "html_url": "https://github.com/team/fixture/pull/2",
        }
        self.crash_preflight = True
        self.puts = 0
        self.preflight_barrier = None
        self.merged = "4" * 40

    def gh(self, method, path, body=None):
        f = self.f
        if "/pulls?" in path:
            return [dict(self.pr)]
        if path.endswith("/pulls/2"):
            if self.crash_preflight:
                self.crash_preflight = False
                raise InterruptedError("controller stopped after guard commit")
            return dict(self.pr)
        if path.endswith("/protection"):
            return {
                "restrictions": {"apps": [{"slug": "kiros"}]},
                "enforce_admins": {"enabled": True},
            }
        if "/git/ref/heads/" in path:
            if self.preflight_barrier:
                self.preflight_barrier.wait(5)
            return {"object": {"sha": f.base}}
        if method == "PUT":
            self.assertEqual(body["sha"], f.candidate)
            self.puts += 1
            self.pr.update(
                merged=True,
                merge_commit_sha=self.merged,
                merged_by={"login": "kiros[bot]"},
            )
            raise InterruptedError("lost PUT acknowledgement")
        if "/git/commits/" in path:
            return {"parents": [{"sha": f.base}, {"sha": f.candidate}]}
        self.fail((method, path))

    def guard(self):
        db = providers._ledger(self.original)
        try:
            row = db.execute(
                "SELECT effect FROM forge_guards WHERE target='team/fixture:main'"
            ).fetchone()
            return row[0] if row else None
        finally:
            db.close()

    def crash_before_put(self):
        self.assertEqual(providers.perform(self.original)["state"], "reconciling")
        self.assertEqual(self.guard(), self.did)
        self.assertEqual(providers.merge_phase(self.original), "preflight")
        self.assertEqual(self.puts, 0)

    def test_two_controllers_resume_preflight_but_only_one_put_can_cross(self):
        with patch.object(providers, "_gh", side_effect=self.gh):
            self.crash_before_put()
            with self.f.reg.transaction() as ctx:
                restarted = delivery.prepare_dispatch(ctx, self.did)
            self.assertFalse(restarted["lookup_only"])
            self.preflight_barrier = threading.Barrier(2)
            with ThreadPoolExecutor(2) as pool:
                observations = list(
                    pool.map(providers.perform, [self.original, restarted])
                )
            self.assertTrue(all(o["state"] == "reconciling" for o in observations))
            self.assertEqual(self.puts, 1)
            self.assertEqual(providers.merge_phase(self.original), "putting")
            result = operations.dispatch(self.f.reg, self.did)
        self.assertEqual(result["receipt"]["observed_revision"], self.merged)
        self.assertIsNone(self.guard())
        self.assertEqual(self.puts, 1)

    def test_unknown_put_with_no_visible_merge_keeps_target_fenced(self):
        self.crash_preflight = False

        def delayed(method, path, body=None):
            if method == "PUT":
                self.puts += 1
                raise InterruptedError("provider outcome unknown")
            return self.gh(method, path, body)

        with patch.object(providers, "_gh", side_effect=delayed):
            for _ in range(3):
                result = operations.dispatch(self.f.reg, self.did)
                self.assertEqual(result["state"], "reconciling")
        self.assertEqual(self.puts, 1)
        self.assertEqual(providers.merge_phase(self.original), "putting")
        self.assertEqual(self.guard(), self.did)

    def test_preflight_cancellation_releases_only_this_guard(self):
        with patch.object(providers, "_gh", side_effect=self.gh):
            self.crash_before_put()
            self.f.call(
                "delivery.cancel",
                {"delivery_id": self.did, "reason": "stop"},
                version=2,
            )
            self.assertEqual(
                operations.dispatch(self.f.reg, self.did)["state"], "cancelled"
            )
            self.assertIsNone(self.guard())
            providers.perform(self.original)
            self.assertEqual(self.puts, 0)
            self.assertIsNone(self.guard())

    def test_revocation_while_a_competing_guard_is_reconciling(self):
        db = providers._ledger(self.original)
        try:
            db.execute(
                "INSERT INTO forge_guards(target,effect) VALUES(?,?)",
                ("team/fixture:main", "other"),
            )
            db.commit()
        finally:
            db.close()
        with patch.object(providers, "_gh", side_effect=self.gh):
            observed = operations.dispatch(self.f.reg, self.did)
            self.assertEqual(observed["state"], "reconciling")
            self.f.grants["owner"] = set()
            result = operations.dispatch(self.f.registry("broker"), self.did)
        self.assertEqual(result["state"], "cancelled")
        self.assertEqual(self.guard(), "other")
        self.assertEqual(self.puts, 0)

    def test_legacy_guard_without_phase_never_reissues(self):
        with patch.object(providers, "_gh", side_effect=self.gh):
            self.crash_before_put()
            db = providers._ledger(self.original)
            try:
                db.execute("DELETE FROM github_draft WHERE effect=?", (self.did,))
                db.commit()
            finally:
                db.close()
            result = operations.dispatch(self.f.reg, self.did)
            self.assertEqual(result["state"], "reconciling")
            self.assertEqual(self.puts, 0)
            self.assertEqual(self.guard(), self.did)


class CancelledReservationTest(unittest.TestCase):
    def test_fresh_request_after_unsent_cancellation_can_ship(self):
        f = test_delivery.DeliveryTest()
        f.setUp()
        self.addCleanup(f.doCleanups)
        params = {"binding": f.binding, "decision_ids": []}
        first = f.call("delivery.request", params, version=1)
        f.call(
            "delivery.cancel",
            {"delivery_id": first["delivery_id"], "reason": "postpone"},
            version=1,
        )
        next_delivery = f.call("delivery.request", params, version=2)
        self.assertNotEqual(first["delivery_id"], next_delivery["delivery_id"])
        self.assertEqual(
            operations.dispatch(f.reg, next_delivery["delivery_id"])["state"],
            "succeeded",
        )
        self.assertEqual(
            f.call("delivery.get", {"delivery_id": first["delivery_id"]})["state"],
            "cancelled",
        )
        self.assertEqual(
            f.call("delivery.request", params, version=3)["delivery_id"],
            next_delivery["delivery_id"],
        )

    def test_request_after_cancel_keeps_a_possibly_issued_effect(self):
        f = test_delivery.DeliveryTest()
        f.setUp()
        self.addCleanup(f.doCleanups)
        params = {"binding": f.binding, "decision_ids": []}
        first = f.call("delivery.request", params, version=1)
        did = first["delivery_id"]
        with f.reg.transaction() as ctx:
            delivery.prepare_dispatch(ctx, did)
        cancelled = f.call(
            "delivery.cancel", {"delivery_id": did, "reason": "stop"}, version=2
        )
        self.assertEqual(cancelled["state"], "reconciling")
        repeated = f.call("delivery.request", params, version=2)
        self.assertEqual(repeated["delivery_id"], did)
        self.assertEqual(repeated["state"], "reconciling")


class IndependentRepositoriesTest(unittest.TestCase):
    def test_fast_delivery_completes_while_separate_repository_is_still_waiting(self):
        slow_entered = threading.Event()
        fast_finished = threading.Event()
        release = threading.Event()
        app = object.__new__(Service)
        app.repositories = {
            ("ws", name): {
                "state_root": "/synthetic/" + name,
                "repository": "/synthetic/" + name,
            }
            for name in ("slow", "fast")
        }

        def dispatch(repo, did):
            if repo == "slow":
                slow_entered.set()
                if not release.wait(5):
                    raise AssertionError("slow provider was never released")
            else:
                if not slow_entered.wait(5):
                    raise AssertionError("slow provider did not start")
                fast_finished.set()

        def registry(root, scope, *args, **kwargs):
            return SimpleNamespace(name=Path(root).name, transaction=nullcontext)

        def run_server():
            try:
                self.assertTrue(
                    fast_finished.wait(4),
                    "fast repository queued behind unrelated provider",
                )
                self.assertFalse(release.is_set())
            finally:
                release.set()

        with (
            patch("kiros.host.Registry", side_effect=registry),
            patch("kiros.host.artifacts.collect"),
            patch("kiros.operations.pending_deliveries", return_value=["dl"]),
            patch(
                "kiros.operations.dispatch",
                side_effect=lambda r, d: dispatch(r.name, d),
            ),
        ):
            app.run(Mock(serve_forever=run_server))

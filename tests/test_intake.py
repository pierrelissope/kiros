import copy
import json
import os
import subprocess
import tempfile
import unittest
from argparse import Namespace
from pathlib import Path
from unittest.mock import patch

from kiros import intake, setup
from kiros.core import Registry, RPCError
from kiros.paths import state_root
from kiros.transport import Client


class IntakeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        home = Path(self.temp.name)
        self.repo = home / "project"
        env = patch.dict(os.environ, {"KIROS_HOME": str(home / "state")})
        env.start()
        self.addCleanup(env.stop)
        self.root = state_root(self.repo)
        self.repo.mkdir()
        subprocess.run(["git", "init", "-q", str(self.repo)], check=True)
        subprocess.run(
            [
                "git",
                "-C",
                str(self.repo),
                "-c",
                "user.name=Fixture",
                "-c",
                "user.email=fixture@example.invalid",
                "-c",
                "commit.gpgsign=false",
                "commit",
                "--allow-empty",
                "-qm",
                "Initial fixture",
            ],
            check=True,
        )
        plan = setup.plan(
            self.repo,
            self.root,
            {"runtimes": ["command"], "default_runtime": "command"},
        )
        setup.apply(self.repo, self.root, plan["plan"])
        self.client = Client(self.repo, self.root)
        self.spec = {
            "intent": "Render the saved reports.",
            "scope": "Reports only.",
            "criteria": [{"id": "visible", "description": "Saved reports render."}],
            "preserve": [],
            "delivery_ceiling": "patch",
        }

    def test_questions_clarifications_proposals_and_disallowed_implicit_work(self):
        inputs = [
            (
                {
                    "event_id": "q",
                    "text": "Can it run locally?",
                    "reply": "Yes, this project uses the local registry.",
                },
                "classify",
                "answer",
            ),
            (
                {"event_id": "a", "text": "Please ship the thing."},
                "classify",
                "clarify",
            ),
            (
                {"event_id": "p", "text": "A possible change.", "objective": self.spec},
                "propose",
                "propose",
            ),
        ]
        for event, action, desired in inputs:
            first = intake.receive(self.client, self.root, "chat", event, action)
            self.assertEqual(first["action"], desired)
            self.assertEqual(
                first, intake.receive(self.client, self.root, "chat", event, action)
            )
        self.assertFalse(self.client("objective.list", {})["items"])
        changed = dict(inputs[0][0], reply="Different interpretation.")
        with self.assertRaisesRegex(RPCError, "different interpretation"):
            intake.receive(self.client, self.root, "chat", changed, "classify")
        denied = Client(self.repo, self.root)
        denied.registry = Registry(
            self.root,
            self.client.scope,
            "ordinary",
            {"contract.read", "objective.write"},
            repository=self.repo,
        )
        with self.assertRaisesRegex(RPCError, "source:chat"):
            intake.receive(denied, self.root, "chat", inputs[0][0], "answer")
        with self.client.registry.transaction() as ctx:
            ctx.put("source_binding", "chat", {"principals": ["different-reader"]})
        with self.assertRaisesRegex(RPCError, "excludes"):
            intake.receive(self.client, self.root, "chat", inputs[0][0], "answer")

    def test_lost_reply_after_each_write_creates_one_dispatch(self):
        event = {
            "event_id": "ship",
            "text": "Implement the report change.",
            "objective": self.spec,
            "execution": {
                "mode": "implement",
                "runtime": "command",
                "playbook": "pstack/refactoring",
                "playbook_reason": "Preserve report behavior while restructuring",
                "limits": {"cost_limit_microusd": None},
                "target": {"kind": "checkout", "id": "fixture"},
            },
        }

        class Disconnect:
            registry = self.client.registry

            def __init__(inner):
                inner.scope = self.client.scope
                inner.failures = {"objective.submit", "run.start"}

            def __call__(inner, method, params, *args):
                result = self.client(method, params, *args)
                if method in inner.failures:
                    inner.failures.remove(method)
                    raise OSError("Dropped acknowledgement.")
                return result

        offline = Disconnect()
        for _ in range(2):
            with self.assertRaisesRegex(OSError, "Dropped"):
                intake.receive(offline, self.root, "chat", event, "dispatch")
        first = intake.receive(offline, self.root, "chat", event, "dispatch")
        self.assertEqual(
            first, intake.receive(offline, self.root, "chat", event, "dispatch")
        )
        run = self.client("run.get", {"run_id": first["run_id"]})
        self.assertEqual(run["playbook"], "pstack/refactoring")
        self.assertEqual(run["playbook_reason"], event["execution"]["playbook_reason"])
        self.assertEqual(len(self.client("objective.list", {})["items"]), 1)
        self.assertEqual(
            len(self.client("state.list", {"resource": "run"})["items"]), 1
        )

    def test_promotion_preserves_audience_and_reports_recurrence(self):
        inputs = json.loads(
            (
                Path(__file__).resolve().parents[1]
                / "examples/campaign/comparison.json"
            ).read_text()
        )
        previous = self.client("objective.submit", {"spec": self.spec}, "seed")
        ids = []
        for i in range(3):
            run = self.client(
                "run.start",
                {
                    "objective_id": previous["objective_id"],
                    "objective_revision": 1,
                    "mode": "implement",
                    "delivery_ceiling": "patch",
                    "target": {"kind": "checkout", "id": "fixture"},
                    "limits": {"cost_limit_microusd": None},
                },
                f"run-{i}",
                i + 1,
            )
            fields = {
                "run_id": run["run_id"],
                "cause": "missing-fixture",
                "cohort": "sha256:" + "a" * 64,
                "audience": "personal",
            }
            ids.append(
                self.client(
                    "friction.record",
                    {**fields, "impact": "high", "observation": "Fixture missing."},
                    f"fr-{i}",
                )["friction_id"]
            )
            self.client(
                "friction.observe",
                {**fields, "eligible": True, "observation": "Needed fixture."},
                f"opp-{i}",
            )
        proposal = {
            "id": "stable-fixture",
            "title": "Add a stable report seed",
            "scope": "Reports seed only.",
            "owner": "maintainer",
            "audience": "personal",
            "criteria": self.spec["criteria"],
            "friction_ids": ids,
            "delivery_ceiling": "patch",
        }
        result = intake.promote(self.client, self.root, proposal, inputs)
        self.assertEqual(result["stage"], "proposed")
        self.assertEqual(len(result["occurrences"]), 3)
        self.assertEqual(result["recurrence"][0]["affected_eligible_runs"], 3)
        self.assertEqual(result["evaluation"]["decision"], "adopt_candidate")
        self.assertEqual(
            result, intake.promote(self.client, self.root, proposal, inputs)
        )
        self.assertEqual(
            len(self.client("state.list", {"resource": "run"})["items"]), 3
        )
        other = Registry(
            self.root,
            self.client.scope,
            "colleague",
            {"objective.read", "state.read"},
            repository=self.repo,
        )
        oid = result["objective"]["objective_id"]
        hidden = other.rpc(
            {
                "version": 2,
                "scope": self.client.scope,
                "request_id": "r",
                "method": "objective.get",
                "params": {"objective_id": oid},
            }
        )
        self.assertEqual(hidden["error"]["code"], "not_found")
        with self.assertRaisesRegex(ValueError, "separately reviewed"):
            intake.promote(
                self.client,
                self.root,
                dict(proposal, id="team", audience="repository"),
                inputs,
            )
        worse = copy.deepcopy(inputs)
        worse["cases"][0]["candidate"]["verdicts"]["title"] = "fail"
        rejected = intake.promote(
            self.client, self.root, dict(proposal, id="worse"), worse
        )
        self.assertEqual(rejected["evaluation"]["decision"], "reject")
        args = Namespace(
            command="improve",
            verb="adopt",
            id="worse",
            decision="unused",
            delivery="unused",
        )
        with self.assertRaisesRegex(ValueError, "ineligible"):
            intake.run(args, self.repo, self.root)

        # Deliver the proposed remedy and accept it under an explicit, bound product decision.
        import sys
        from datetime import datetime, timedelta, timezone

        from kiros import operations, worker

        for item in self.client("state.list", {"resource": "run"})["items"]:
            run = self.client("run.get", {"run_id": item["resource_id"]})
            self.client(
                "run.cancel",
                {"run_id": run["run_id"], "reason": "Historical fixture."},
                "fixture-end-" + run["run_id"],
                run["version"],
            )
        run = self.client(
            "run.start",
            {
                "objective_id": oid,
                "objective_revision": 1,
                "mode": "implement",
                "delivery_ceiling": "patch",
                "target": {
                    "kind": "checkout",
                    "id": self.client.scope["repository_id"],
                },
                "limits": {"cost_limit_microusd": None},
            },
            "implement-remedy",
            1,
        )
        rid = run["run_id"]
        worked = worker.run_once(
            self.client,
            self.repo,
            "command",
            [
                sys.executable,
                "-c",
                'from pathlib import Path; Path("seed.txt").write_text("deterministic report fixture")',
            ],
        )
        self.assertEqual(worked["status"], "completed", worked)
        self.assertEqual(worked["run_id"], rid)
        reservation = operations.patch(self.client, rid, [], "ship-seed", False)
        delivery = operations.dispatch(self.client.registry, reservation["delivery_id"])
        self.assertEqual(delivery["state"], "succeeded")
        candidate = delivery["binding"]["subject"]["candidate"]
        question = (
            f"Adopt evaluation {result['evaluation_digest']} on candidate {candidate}?"
        )
        expiry = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()
        decision = self.client(
            "decision.request",
            {
                "run_id": rid,
                "purpose": "product",
                "question": question,
                "choices": ["adopt", "reject"],
                "expires_at": expiry,
            },
            "review-seed",
        )
        self.client(
            "decision.resolve",
            {
                "decision_id": decision["decision_id"],
                "answer": "approve",
                "choice": "adopt",
                "justification": "The bound evaluation and patch passed.",
            },
            "adopt-seed",
            decision["version"],
        )
        args = Namespace(
            command="improve",
            verb="adopt",
            id=proposal["id"],
            decision=decision["decision_id"],
            delivery=delivery["delivery_id"],
        )
        adopted = intake.run(args, self.repo, self.root)
        self.assertEqual(adopted["stage"], "adopted")
        self.assertEqual({d["state"] for d in adopted["occurrences"]}, {"addressed"})
        aid = adopted["adoption"]["evaluation_artifact_id"]
        artifact = self.client("artifact.get", {"artifact_id": aid})
        self.assertEqual(
            (artifact["sha256"], artifact["run_id"]), (result["evaluation_digest"], rid)
        )
        self.assertEqual(
            adopted["adoption"], intake.run(args, self.repo, self.root)["adoption"]
        )

        # A reviewed summary can be proposed to the team without republishing private occurrence IDs.
        shared_occurrence = self.client(
            "friction.record",
            {
                "run_id": result["occurrences"][0]["run_id"],
                "cause": "missing-fixture",
                "cohort": "sha256:" + "a" * 64,
                "audience": "repository",
                "impact": "high",
                "observation": "Shared report: seed setup is missing.",
            },
            "shared-observation",
        )
        shared = intake.promote(
            self.client,
            self.root,
            dict(
                proposal,
                id="team-seed",
                audience="repository",
                friction_ids=[shared_occurrence["friction_id"]],
            ),
            inputs,
        )
        self.assertNotEqual(shared["objective"]["objective_id"], oid)
        self.assertEqual(shared["stage"], "proposed")
        self.assertEqual(
            [o["friction_id"] for o in shared["occurrences"]],
            [shared_occurrence["friction_id"]],
        )
        view = other.rpc(
            {
                "version": 2,
                "request_id": "read-shared",
                "scope": self.client.scope,
                "method": "objective.get",
                "params": {"objective_id": shared["objective"]["objective_id"]},
            }
        )
        self.assertEqual(
            view["result"]["objective_id"], shared["objective"]["objective_id"]
        )
        self.assertFalse(any(fid in json.dumps(view) for fid in ids))
        invalid = Namespace(
            command="improve",
            verb="adopt",
            id="team-seed",
            decision=decision["decision_id"],
            delivery=delivery["delivery_id"],
        )
        with self.assertRaisesRegex(ValueError, "own observed delivery"):
            intake.run(invalid, self.repo, self.root)

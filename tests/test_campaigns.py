import copy
import json
import tempfile
import unittest
from argparse import Namespace
from pathlib import Path
from unittest.mock import patch

from kiros import campaigns
from kiros.core import RPCError

EXAMPLES = Path(__file__).resolve().parents[1] / "examples/campaign"


def example(name):
    return json.loads((EXAMPLES / name).read_text())


class CampaignClient:
    def __init__(self, name):
        self.scope = {"workspace_id": "workspace", "repository_id": name}
        self.objectives = {}
        self.runs = {}
        self.deliveries = []
        self.evidence = []
        self.drop_start = False
        self.private = False
        self.permitted = True

    def __call__(self, method, params, key=None, version=None):
        if self.private:
            raise RPCError("forbidden", "Private repository.")
        if method == "contract.describe":
            return {"capabilities": ["objective.write", "objective.read"]}
        if method == "objective.submit":
            self.objectives.setdefault(
                key,
                {
                    "objective_id": self.scope["repository_id"] + "/objective",
                    "objective_revision": 1,
                    "version": 1,
                    "spec": params["spec"],
                },
            )
            return self.objectives[key]
        if method == "objective.get":
            return next(iter(self.objectives.values()))
        if method == "run.start":
            if key not in self.runs:
                self.runs[key] = {
                    "run_id": key,
                    "objective_id": params["objective_id"],
                    "objective_revision": 1,
                    "version": 1,
                    "state": "running",
                    "base": "a" * 40,
                    "candidate": "b" * 40,
                    "progress": {
                        "phase": "implement",
                        "next_action": "Verify candidate",
                    },
                    "pins": {"policy_digest": "sha256:" + "0" * 64},
                }
            if self.drop_start:
                self.drop_start = False
                raise OSError("Acknowledgement was lost.")
            return self.runs[key]
        if method == "run.get":
            return self.runs[params["run_id"]]
        if method == "state.list":
            resource = params["resource"]
            values = {
                "delivery": self.deliveries,
                "decision": [],
                "evidence": self.evidence,
            }
            return {
                "items": [
                    {"resource_id": d[resource + "_id"]} for d in values[resource]
                ],
                "next_cursor": None,
                "snapshot_cursor": "s1",
            }
        if method in {"delivery.get", "evidence.get"}:
            identity = next(iter(params.values()))
            return next(
                d
                for d in self.deliveries + self.evidence
                if identity in (d.get("delivery_id"), d.get("evidence_id"))
            )
        if method == "delivery.evaluate":
            return {
                "eligible": self.permitted,
                "binding": params["binding"],
                "run_version": 1,
                "reasons": []
                if self.permitted
                else [{"code": "stale_policy", "message": "Policy changed."}],
            }
        if method == "delivery.request":
            doc = {
                "delivery_id": key,
                "binding": params["binding"],
                "state": "requested",
            }
            self.deliveries.append(doc)
            return doc
        raise AssertionError(method)


class CampaignTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.manifest = self.root / "campaign.json"
        value = example("campaign.json")
        value["waves"][0]["health"] = {"check_id": "health", "issuer": "monitor"}
        self.manifest.write_text(json.dumps(value))
        self.clients = {
            name: CampaignClient(name) for name in ("pilot", "service", "coordinator")
        }
        grant = patch.object(
            campaigns,
            "client_for",
            side_effect=lambda path: self.clients[Path(path).name],
        )
        grant.start()
        self.addCleanup(grant.stop)

    def cli(self, verb):
        return campaigns.run(
            Namespace(
                command="campaign",
                verb=verb,
                manifest=self.manifest,
                id="report-header-rollout",
            ),
            self.root / "coordinator",
            self.root,
        )

    def test_loss_pause_health_replay_and_second_repository_policy(self):
        self.assertEqual(len(self.cli("plan")["waves"]), 2)
        pilot, service = self.clients["pilot"], self.clients["service"]
        pilot.drop_start = True
        self.assertEqual(self.cli("start")["counts"]["unavailable"], 1)
        self.cli("start")
        self.cli("advance")
        self.assertEqual(len(pilot.runs), 1)
        self.assertEqual(len(pilot.objectives), 1)
        self.assertFalse(service.objectives)
        self.cli("advance")
        self.assertEqual(len(pilot.deliveries), 1)
        pilot.deliveries[0].update(
            state="succeeded",
            receipt={"observed_at": "2026-01-03T10:00:00Z", "provider_receipt": "p1"},
        )
        self.assertEqual(self.cli("advance")["waves"][0][0]["state"], "waiting_health")
        self.cli("pause")
        self.assertTrue(self.cli("advance")["paused"])
        subject = pilot.deliveries[0]["binding"]["subject"]
        proof = {
            "subject": subject,
            "issuer": "monitor",
            "check": {"check_id": "health", "verdict": "pass"},
            "recorded_at": "2026-01-03T11:00:00Z",
            "evidence_id": "h1",
        }
        pilot.evidence = [dict(proof, issuer="author")]
        self.assertEqual(self.cli("resume")["waves"][0][0]["state"], "waiting_health")
        pilot.evidence = [proof]
        self.cli("advance")
        self.assertEqual(len(service.runs), 1)
        service.permitted = False
        result = self.cli("advance")
        self.assertEqual(result["counts"], {"achieved": 1, "waiting_policy": 1})
        self.assertFalse(result["achieved"])
        self.assertFalse(service.deliveries)
        self.assertEqual(len(pilot.deliveries), 1)
        pilot.private = True
        redacted = self.cli("status")["waves"][0][0]
        self.assertEqual(redacted["state"], "restricted")
        self.assertFalse(
            {"scope", "objective_id", "receipts", "run_id"} & set(redacted)
        )

    def test_conflicting_trigger_and_scope_change(self):
        self.cli("start")
        value = json.loads(self.manifest.read_text())
        value["max_active"] = 20
        self.manifest.write_text(json.dumps(value))
        with self.assertRaisesRegex(ValueError, "different manifest"):
            self.cli("start")
        self.clients["pilot"].scope = {
            "workspace_id": "different",
            "repository_id": "pilot",
        }
        self.assertEqual(self.cli("status")["waves"][0][0]["state"], "unavailable")

    def test_quality_gate_control_and_unknown_costs(self):
        report = example("comparison.json")
        self.assertEqual(campaigns.compare(report)["decision"], "adopt_candidate")
        bad = copy.deepcopy(report)
        bad["cases"][0]["candidate"]["verdicts"]["title"] = "fail"
        bad["cases"][0]["candidate"]["attempts"].append(
            {"outcome": "abandoned", "cost_microusd": 50}
        )
        result = campaigns.compare(bad)
        self.assertEqual(result["decision"], "reject")
        self.assertEqual(result["totals"]["candidate"]["known_microusd"], 45 * 6 + 50)
        drift = copy.deepcopy(report)
        drift["cases"][-1]["candidate"]["wall_ms"] = 5000
        self.assertEqual(campaigns.compare(drift)["decision"], "inconclusive")
        limited = dict(report, cases=report["cases"][:2] + report["cases"][-1:])
        self.assertEqual(campaigns.compare(limited)["decision"], "inconclusive")
        unknown = copy.deepcopy(report)
        unknown["metric"] = "cost_microusd"
        unknown["cases"][0]["candidate"]["attempts"][0]["cost_microusd"] = None
        self.assertEqual(campaigns.compare(unknown)["decision"], "inconclusive")

    def test_scorecard_includes_abandoned_attempts_and_follow_up(self):
        report = example("scorecard.json")
        score = campaigns.scorecard(report)
        self.assertEqual(
            (score["eligible_changes"], score["accepted_changes"], score["attempts"]),
            (2, 1, 3),
        )
        self.assertEqual((score["known_microusd"], score["unpriced_attempts"]), (90, 1))
        self.assertIsNone(score["all_attempt_cost_per_accepted_microusd"])
        self.assertEqual(score["active_minutes_per_accepted"], 5)
        self.assertEqual(score["quality"]["rolled_back"]["rate"], 0)
        report["followup_days"] = 30
        score = campaigns.scorecard(report)
        self.assertIsNone(score["quality"]["rolled_back"]["rate"])
        self.assertEqual(score["pending_followup"], 1)


class LocalCampaignJourney(unittest.TestCase):
    def test_patch_receipts_advance_two_real_repositories(self):
        import os
        import subprocess
        import sys

        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            env = {
                **os.environ,
                "KIROS_HOME": str(directory / "registry"),
                "PYTHONPATH": str(EXAMPLES.parents[1]),
            }

            def cli(checkout, *args):
                process = subprocess.run(
                    [sys.executable, "-m", "kiros", *map(str, args)],
                    cwd=checkout,
                    env=env,
                    text=True,
                    capture_output=True,
                    check=False,
                )
                self.assertEqual(
                    process.returncode, 0, (args, process.stderr, process.stdout)
                )
                return json.loads(process.stdout)

            choices = directory / "choices.json"
            choices.write_text(
                json.dumps({"runtimes": ["command"], "default_runtime": "command"})
            )
            for name in ("coordinator", "pilot", "service"):
                repo = directory / name
                repo.mkdir()
                subprocess.run(["git", "init", "-q", str(repo)], check=True)
                subprocess.run(
                    [
                        "git",
                        "-C",
                        str(repo),
                        "-c",
                        "user.name=Kiros Fixture",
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
                plan = cli(repo, "setup", "plan", "--choices", choices)
                cli(repo, "setup", "apply", "--plan", plan["plan"])
            coordinator = directory / "coordinator"
            manifest = directory / "rollout.json"
            manifest.write_bytes((EXAMPLES / "campaign.json").read_bytes())
            first = cli(coordinator, "campaign", "start", manifest)
            identity = first["id"]
            self.assertIn("run_id", first["waves"][0][0])
            self.assertNotIn("run_id", first["waves"][1][0])
            for index, name in enumerate(("pilot", "service")):
                checkout = directory / name
                worker = cli(
                    checkout,
                    "worker",
                    "once",
                    "--runtime",
                    "command",
                    "--",
                    sys.executable,
                    "-c",
                    'from pathlib import Path; Path("report.txt").write_text("Report title")',
                )
                self.assertEqual(worker["status"], "completed")
                staged = cli(coordinator, "campaign", "advance", identity)
                delivery = cli(
                    checkout,
                    "delivery",
                    "dispatch",
                    staged["waves"][index][0]["delivery_id"],
                )
                self.assertEqual(delivery["state"], "succeeded")
                state = cli(coordinator, "campaign", "advance", identity)
                receipt = state["waves"][index][0]["receipts"][0]
                self.assertEqual(receipt["action"], "patch")
                self.assertTrue(receipt["patch_artifact_id"])
            self.assertEqual(state["counts"], {"achieved": 2})
            self.assertTrue(cli(coordinator, "campaign", "start", manifest)["achieved"])

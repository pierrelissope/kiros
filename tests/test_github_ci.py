import base64
import copy
import importlib.util
import io
import json
import os
import subprocess
import tempfile
import unittest
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import test_delivery

from kiros import artifacts, delivery, evidence, execution, github_ci, providers
from kiros.paths import digest

EXAMPLE = Path(__file__).resolve().parents[1] / "examples/github-ci"


def load_grader():
    spec = importlib.util.spec_from_file_location("reference_ci", EXAMPLE / "grader.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Provider:
    def __init__(self, request, entry):
        repo = {"id": 111, "full_name": "team/verifier"}
        self.request = request
        self.entry = entry
        ref = entry["workflow_revision"]
        self.run = {
            "id": 91,
            "repository": repo,
            "head_repository": repo,
            "event": "workflow_dispatch",
            "status": "completed",
            "conclusion": "success",
            "workflow_id": 77,
            "head_sha": ref,
            "path": entry["workflow_path"],
            "run_attempt": 1,
        }
        self.job = {
            "id": 92,
            "run_id": 91,
            "head_sha": ref,
            "name": entry["job"],
            "status": "completed",
            "conclusion": "success",
            "steps": [
                {"name": "Grade candidate", "conclusion": "success"},
                {"name": "Publish attestation", "conclusion": "success"},
            ],
            "completed_at": artifacts.timestamp(
                datetime.now(timezone.utc) - timedelta(seconds=5)
            ),
        }
        s = request["subject"]
        self.report = {
            "request": request,
            "kind": "candidate",
            "workflow_revision": ref,
            "github_run_id": 91,
            "github_attempt": 1,
            "image": entry["image"],
            "environment": entry["environment"],
            "source_repository_id": 222,
            "actual_base": s["base"],
            "actual_candidate": s["candidate"],
            "baseline_result": "wrong_json_type",
            "candidate_result": "valid",
        }
        self.archive_digest = None
        self.workflow = (EXAMPLE / entry["workflow_path"]).read_bytes()

    def archive(self):
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as archive:
            archive.writestr(zipfile.ZipInfo("report.json"), json.dumps(self.report))
        return data.getvalue()

    def json(self, path):
        if path == "repos/team/source":
            return {"id": 222, "full_name": "team/source"}
        if path.endswith("/actions/runs/91"):
            return self.run
        if "/contents/" in path:
            name = path.partition("/contents/")[2].partition("?")[0]
            data = (
                self.workflow
                if name == self.entry["workflow_path"]
                else (EXAMPLE / name).read_bytes()
            )
            return {
                "type": "file",
                "path": name,
                "encoding": "base64",
                "content": base64.b64encode(data).decode(),
            }
        if "/jobs?" in path:
            return {"total_count": 1, "jobs": [self.job]}
        if "/artifacts?" in path:
            blob = self.archive()
            a = {
                "id": 93,
                "name": "kiros-attestation-91-1",
                "size_in_bytes": len(blob),
                "digest": self.archive_digest or digest(blob),
                "expired": False,
                "workflow_run": {"id": 91, "repository_id": 111},
            }
            return {"total_count": 1, "artifacts": [a]}
        raise AssertionError(path)

    def bytes(self, path, limit):
        assert path.endswith("/actions/artifacts/93/zip")
        return self.archive()


class ProtectedCITest(unittest.TestCase):
    def setUp(self):
        self.fixture = test_delivery.DeliveryTest()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        f = self.fixture
        f.profile["checks"]["contract"]["required_producer"] = "protected_ci"
        f.install()
        f.binding["subject"]["pins"] = f.pins
        f.binding["policy_digest"] = f.pins["policy_digest"]
        rname = ".github/workflows/kiros-verify.yml"
        self.entry = {
            "workflow_path": rname,
            "grader_path": "grader.py",
            "workflow_revision": "3" * 40,
            "workflow_digest": digest((EXAMPLE / rname).read_bytes()),
            "grader_digest": digest((EXAMPLE / "grader.py").read_bytes()),
            "verifier_repository": "team/verifier",
            "source_repository": "team/source",
            "verifier_repository_id": 111,
            "source_repository_id": 222,
            "workflow_id": 77,
            "definition_digest": evidence.definition_digest(f.profile, "contract"),
            "environment": "isolated",
            "job": "Kiros protected CLI check",
            "image": "python@sha256:" + "1" * 64,
            "comparison": "regression",
        }
        with f.reg.transaction() as c:
            run = c.get("run", "r")
            run["pins"] = f.pins
            c.put("run", "r", run)
            state = execution.state(c, "r")
            state["inputs"] = f.inputs
            execution.store(c, "r", state)
        (f.root / "github-ci.json").write_text(
            json.dumps(
                {"version": 2, "scope": f.scope, "checks": {"contract": self.entry}}
            )
        )
        self.request = json.loads(
            base64.urlsafe_b64decode(
                github_ci.challenge(f.reg, "r", "contract", "fix")["request_b64"]
            )
        )
        self.api = Provider(self.request, self.entry)

    def load(self, run="r"):
        return github_ci.import_run(
            self.fixture.reg, run, "contract", "fix", 91, api=self.api
        )

    def test_exact_provider_attempt_is_idempotent_and_independent(self):
        one = self.load()
        two = self.load()
        self.assertEqual(one, two)
        self.assertEqual(one["evidence"]["issuer"], "github-ci:111:77")
        self.assertEqual(one["evidence"]["check"]["verdict"], "pass")
        with self.fixture.reg.transaction() as c:
            eid = one["evidence"]["evidence_id"]
            self.assertEqual(
                c.get("evidence-origin", eid)["observed_at"],
                self.api.job["completed_at"],
            )
            self.assertEqual(
                json.loads(artifacts.read_bytes(c, one["artifact_id"]))[
                    "archive_digest"
                ],
                digest(self.api.archive()),
            )
            verify = copy.deepcopy(c.get("run", "r"))
            verify.update(
                run_id="v", mode="verify", verify_subject=self.request["subject"]
            )
            c.put("run", "v", verify)
        self.assertEqual(self.load("v"), one)

    def test_provider_and_candidate_substitutions_do_not_record_evidence(self):
        mutations = [
            lambda a: a.run.update(head_sha="4" * 40),
            lambda a: a.run.update(event="pull_request_target"),
            lambda a: a.run.update(workflow_id=81),
            lambda a: a.report.update(actual_candidate="a" * 40),
            lambda a: a.report.update(kind="integration"),
            lambda a: a.report.update(source_repository_id=333),
            lambda a: a.report.update(github_attempt=2),
            lambda a: a.report.update(environment="interactive"),
            lambda a: a.job.update(conclusion="skipped"),
            lambda a: a.report.update(baseline_result="bad_default"),
            lambda a: a.report.update(image="python:latest"),
            lambda a: setattr(a, "workflow", b"untrusted"),
            lambda a: setattr(a, "archive_digest", digest(b"different")),
        ]
        for mutate in mutations:
            self.api = Provider(self.request, self.entry)
            mutate(self.api)
            with self.subTest(mutation=mutate), self.assertRaises(ValueError):
                self.load()
        with self.fixture.reg.transaction() as c:
            self.assertFalse(c.records("evidence"))
            self.assertFalse(c.records("artifact"))

    def test_other_ci_identity_and_retired_workflow_do_not_fill_enrolled_slot(self):
        fixture = self.fixture
        check = {
            "check_id": "contract",
            "definition_digest": self.entry["definition_digest"],
            "criterion_id": "fix",
            "expected": "correct output",
            "observed": "claimed pass",
            "baseline": "red",
            "verdict": "pass",
            "coverage": "preserved",
            "environment": "isolated",
            "artifact_ids": [],
            "replay": "make verify",
        }
        fixture.grants["ci"].add("producer:protected_ci")
        fixture.call(
            "evidence.record",
            {"subject": self.request["subject"], "check": check},
            "ci",
        )
        binding = dict(
            fixture.binding,
            action="merge",
            target={"kind": "branch", "id": "main"},
            expected_target_revision=fixture.base,
        )

        def obligation():
            preview = fixture.call(
                "delivery.evaluate", {"binding": binding, "decision_ids": []}
            )
            return next(
                c["state"]
                for c in preview["required_checks"]
                if c["check_id"] == "contract"
            )

        self.assertEqual(obligation(), "missing")
        self.load()
        self.assertEqual(obligation(), "satisfied")
        config = fixture.root / "github-ci.json"
        doc = json.loads(config.read_bytes())
        doc["checks"]["contract"]["workflow_revision"] = "9" * 40
        config.write_text(json.dumps(doc))
        self.assertEqual(obligation(), "missing")

    def test_failed_grade_cannot_be_submitted_as_a_pass_and_late_probe_rejected(self):
        self.api.report["candidate_result"] = "wrong_json_type"
        self.api.run["conclusion"] = "failure"
        self.api.job["conclusion"] = "failure"
        self.api.job["steps"][0]["conclusion"] = "failure"
        self.assertEqual(self.load()["evidence"]["check"]["verdict"], "fail")
        self.api.job["completed_at"] = "2000-01-01T00:00:00Z"
        with self.assertRaisesRegex(ValueError, "time window"):
            self.load()

    def test_reference_grader_exercises_expected_cause_and_preservation(self):
        module = load_grader()
        for given, expected in [
            (('{"row_count":"2"}', "Rows: 2\n"), "wrong_json_type"),
            (('{"row_count":2}', "Rows: 2\n"), "valid"),
            (('{"row_count":2}', "Rows: 9\n"), "bad_default"),
            (('{"row_count":true}', "Rows: 2\n"), "wrong_value"),
        ]:
            with patch.object(module, "observe", side_effect=given):
                self.assertEqual(module.grade("fixture.py", "image"), expected)


class ContainerGraderTest(unittest.TestCase):
    @unittest.skipUnless(
        os.environ.get("KIROS_TEST_CONTAINER_GRADER") == "1",
        "uses the locally cached enrolled image",
    )
    def test_real_candidate_and_baseline_in_restricted_containers(self):
        image = json.loads((EXAMPLE / "enrollment.example.json").read_bytes())[
            "checks"
        ]["cli-contract"]["image"]
        subprocess.run(
            ["docker", "image", "inspect", image],
            check=True,
            capture_output=True,
            timeout=10,
        )
        grader = load_grader()
        original = (EXAMPLE.parent / "pack/fixture/report.py").read_text()
        with tempfile.TemporaryDirectory() as td:
            source = Path(td) / "report.py"
            source.write_text(original)
            self.assertEqual(grader.grade(source, image), "wrong_json_type")
            source.write_text(original.replace("str(count)", "count"))
            self.assertEqual(grader.grade(source, image), "valid")


class DraftRecoveryTest(unittest.TestCase):
    def setUp(self):
        self.fixture = test_delivery.DeliveryTest()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        f = self.fixture
        (f.root / "providers.json").write_text(
            json.dumps(
                {
                    "github": {
                        "repository": "team/source",
                        "branches": ["main"],
                        "writer_login": "kiros[bot]",
                    }
                }
            )
        )
        target = {"kind": "branch", "id": "main"}
        with f.reg.transaction() as c:
            r = c.get("run", "r")
            r.update(target=target, delivery_ceiling="pull_request")
            c.put("run", "r", r)
            o = c.get("objective", "o")
            o["spec"]["delivery_ceiling"] = "pull_request"
            c.put("objective", "o", o)
        b = dict(
            f.binding,
            action="pull_request",
            target=target,
            expected_target_revision=f.base,
        )
        self.did = f.call(
            "delivery.request", {"binding": b, "decision_ids": []}, version=1
        )["delivery_id"]
        self.posts = []
        self.ref = None
        self.pr = []

    def gh(self, method, path, body=None):
        f = self.fixture
        if method == "GET":
            return self.pr if "/pulls?" in path else {"object": {"sha": f.base}}
        self.posts.append(body)
        self.pr = [
            {
                "id": 5,
                "number": 2,
                "head": {
                    "ref": "kiros/" + f.candidate,
                    "sha": f.candidate,
                    "repo": {"full_name": "team/source"},
                },
                "user": {"login": "kiros[bot]"},
                "base": {"ref": "main"},
                "body": body["body"],
                "html_url": "https://github.com/team/source/pull/2",
            }
        ]
        raise RuntimeError("lost create ack")

    def git(self, root, command, *args):
        import subprocess

        if command == "push":
            self.ref = self.fixture.candidate
            raise RuntimeError("crashed after branch publication")
        return subprocess.CompletedProcess(args, 0, stdout=(self.ref or "").encode())

    def tick(self):
        with self.fixture.reg.transaction() as c:
            plan = delivery.prepare_dispatch(c, self.did)
        with (
            patch.object(providers, "_gh", side_effect=self.gh),
            patch.object(providers, "git", side_effect=self.git),
        ):
            observed = providers.perform(plan)
        with self.fixture.reg.transaction() as c:
            return delivery.complete_dispatch(c, self.did, observed)

    def test_confirmed_branch_resumes_once_and_ambiguous_post_is_lookup_only(self):
        self.assertEqual(self.tick()["state"], "reconciling")
        self.assertTrue(self.ref)
        self.assertEqual(self.tick()["state"], "reconciling")
        self.assertFalse(self.posts)
        self.assertEqual(self.tick()["state"], "reconciling")
        saved = self.pr
        self.pr = []
        self.assertEqual(self.tick()["state"], "reconciling")
        self.assertEqual(len(self.posts), 1)
        self.pr = saved
        self.assertEqual(self.tick()["receipt"]["pull_request_id"], "2")
        self.assertEqual(len(self.posts), 1)

    def test_revocation_after_branch_retains_partial_effect_without_opening_pr(self):
        self.tick()
        self.fixture.grants["owner"].discard("*")
        self.fixture.grants["owner"].add("delivery.dispatch")
        self.assertEqual(self.tick()["state"], "cancelled")
        self.assertFalse(self.posts)

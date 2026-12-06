import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

from kiros import isolation, setup
from kiros.core import Registry, RPCError
from kiros.paths import DATA, state_root
from kiros.worker import run_once


def git(repo, *args):
    return subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, check=True, text=True
    ).stdout.strip()


class ExecutionTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        home = Path(temp.name)
        env = patch.dict(os.environ, {"KIROS_HOME": str(home / "home")})
        env.start()
        self.addCleanup(env.stop)
        self.repo = home / "reports"
        example = DATA / "examples/pack"
        shutil.copytree(example / "fixture", self.repo)
        config = self.repo / ".kiros"
        shutil.copytree(example / "packs", config / "packs")
        shutil.copy2(example / "packs.lock.json", config / "packs.lock.json")
        profile = json.loads((example / "profile.json").read_text())
        profile["limits"]["cost_limit_microusd"] = None
        git(self.repo, "init", "-b", "main")
        git(self.repo, "config", "user.name", "Test")
        git(self.repo, "config", "user.email", "test@example.org")
        git(self.repo, "add", ".")
        git(self.repo, "commit", "-qm", "baseline")
        self.base = git(self.repo, "rev-parse", "HEAD")
        self.root = state_root(self.repo)
        self.scope = {"workspace_id": "solo", "repository_id": "reports"}
        installation = setup.plan(
            self.repo, self.root, {**self.scope, "profile": profile}, adopt=True
        )
        setup.apply(self.repo, self.root, installation["plan"])
        self.registry = Registry(self.root, self.scope, repository=self.repo)
        self.rpc = self.client(self.registry)
        spec = {
            "intent": "Fix CLI count",
            "scope": "Reports CLI",
            "preserve": ["Text output"],
            "criteria": [
                {
                    "id": "cli-contract",
                    "description": "An integer row count and preserved text",
                }
            ],
            "delivery_ceiling": "patch",
        }
        self.obj = self.rpc("objective.submit", {"spec": spec}, key="submit")

    def client(self, registry):
        def rpc(method, params, key=None, version=None):
            q = {
                "version": 2,
                "scope": self.scope,
                "request_id": uuid.uuid4().hex,
                "method": method,
                "params": params,
            }
            if key:
                q["idempotency_key"] = key
            if version is not None:
                q["expected_version"] = version
            response = registry.rpc(q)
            if "error" in response:
                error = response["error"]
                raise RPCError(error["code"], error["message"])
            return response["result"]

        return rpc

    def start(self, **params):
        actual = self.rpc("objective.get", {"objective_id": self.obj["objective_id"]})
        p = {
            "objective_id": self.obj["objective_id"],
            "objective_revision": 1,
            "mode": "implement",
            "target": {"kind": "branch", "id": "main"},
            "delivery_ceiling": "patch",
            "limits": {"cost_limit_microusd": None},
            **params,
        }
        return self.rpc("run.start", p, key=uuid.uuid4().hex, version=actual["version"])

    def test_admitted_units_pass_findings_and_keep_the_implementation_candidate(self):
        def unit(uid, kind, depends_on):
            return {
                "unit_id": uid,
                "title": f"Own only {uid}",
                "kind": kind,
                "depends_on": depends_on,
                "criterion_ids": ["cli-contract"] if kind == "implement" else [],
                "required_capabilities": [],
            }

        run = self.start(
            units=[
                unit("trace", "investigate", []),
                unit("fix", "implement", ["trace"]),
                unit("inspect", "investigate", ["fix"]),
            ],
        )
        self.assertFalse(
            run_once(
                self.rpc, self.repo, "codex", [sys.executable], kinds=["implement"]
            )["worked"]
        )
        trace = run_once(
            self.rpc,
            self.repo,
            "codex",
            [sys.executable, "-c", "print('count is a string')"],
        )
        self.assertEqual(trace["status"], "completed", trace)
        command = (
            "from pathlib import Path; import sys,json; brief=json.load(sys.stdin); "
            "assert brief['assignment']['title'] == 'Own only fix'; "
            "assert brief['dependency_summaries'] == {'trace':'count is a string'}; "
            "p=Path('report.py'); p.write_text(p.read_text().replace('str(count)','count')); "
            "print('fixed count')"
        )
        fix = run_once(self.rpc, self.repo, "codex", [sys.executable, "-c", command])
        self.assertEqual(fix["status"], "completed", fix)
        completed_fix = self.rpc("run.get", {"run_id": run["run_id"]})
        inspect = run_once(
            self.rpc,
            self.repo,
            "codex",
            [
                sys.executable,
                "-c",
                "import json,sys; assert json.load(sys.stdin)['dependency_summaries'] == {'fix':'fixed count'}; print('inspected')",
            ],
        )
        self.assertEqual(inspect["status"], "completed", inspect)
        done = self.rpc("run.get", {"run_id": run["run_id"]})
        self.assertEqual(done["candidate"], completed_fix["candidate"])
        self.assertNotEqual(done["candidate"], run["base"])
        self.assertEqual(done["state"], "completed")
        self.assertEqual(done["outcome"]["kind"], "change")
        self.assertFalse(done["outcome"]["open_criterion_ids"])
        self.assertGreaterEqual(len(done["outcome"]["artifact_ids"]), 3)

    def test_new_regression_test_runs_against_the_old_product(self):
        profile = json.loads(setup.load_inputs(self.repo, self.root)["profile"])
        check = profile["checks"]["cli-contract"]
        check.pop("oracle")
        check["required_producer"] = "assigned"
        check["regression_overlay"] = {
            "test_paths": ["regression_case.py"],
            "failure_marker": "count-must-be-an-integer",
        }
        profile["capabilities"]["cli-contract"]["argv"] = [
            sys.executable,
            "regression_case.py",
        ]
        setup.apply(
            self.repo,
            self.root,
            setup.plan(self.repo, self.root, {"profile": profile})["plan"],
        )
        run = self.start()
        self.assertFalse((self.repo / "regression_case.py").exists())
        test_source = (
            "import json, subprocess, sys\n"
            "report = subprocess.check_output([sys.executable, 'report.py', '--json'])\n"
            "assert isinstance(json.loads(report)['row_count'], int), 'count-must-be-an-integer'\n"
        )
        base_source = (self.repo / "report.py").read_text()
        self.assertIn("str(count)", base_source)
        command = (
            "from pathlib import Path; "
            f"Path('regression_case.py').write_text({test_source!r}); "
            "p=Path('report.py'); p.write_text(p.read_text().replace('str(count)','count'))"
        )
        result = run_once(self.rpc, self.repo, "codex", [sys.executable, "-c", command])
        self.assertEqual(result["status"], "completed", result)
        evidence = self.rpc("evidence.get", {"evidence_id": result["evidence_ids"][0]})
        self.assertEqual(evidence["check"]["baseline"], "red")
        self.assertEqual(evidence["check"]["verdict"], "pass")
        self.assertEqual(evidence["subject"]["base"], run["base"])
        self.assertEqual(len(evidence["check"]["artifact_ids"]), 2)
        self.assertEqual((self.repo / "report.py").read_text(), base_source)

    def test_existing_behavior_requires_evidence_to_report_an_existing_fix(self):
        report = self.repo / "report.py"
        report.write_text(report.read_text().replace("str(count)", "count"))
        git(self.repo, "add", "report.py")
        git(self.repo, "commit", "-qm", "Existing fix")
        profile = json.loads(setup.load_inputs(self.repo, self.root)["profile"])
        profile["checks"]["cli-contract"]["oracle"].pop("regression")
        probe_file = self.repo / "report-cases.json"
        probes = json.loads(probe_file.read_text())
        probes["count-type"].pop("original_failure")
        probe_file.write_text(json.dumps(probes))
        from kiros.paths import digest

        profile["checks"]["cli-contract"]["oracle"]["sources"]["report-cases.json"] = (
            digest(probe_file.read_bytes())
        )
        git(self.repo, "add", "report-cases.json")
        git(self.repo, "commit", "-qm", "Enroll the existing behavior")
        plan = setup.plan(self.repo, self.root, {"profile": profile})
        setup.apply(self.repo, self.root, plan["plan"])
        run = self.start()
        result = run_once(
            self.rpc,
            self.repo,
            "codex",
            [sys.executable, "-c", "print('already works')"],
        )
        self.assertEqual(result["status"], "completed", result)
        done = self.rpc("run.get", {"run_id": run["run_id"]})
        self.assertEqual(done["outcome"]["kind"], "existing_fix")
        self.assertEqual(done["outcome"]["fixed_revision"], run["base"])
        self.assertTrue(done["outcome"]["evidence_ids"])

    def test_real_candidate_and_independent_verification(self):
        run = self.start()
        runner = [
            sys.executable,
            "-c",
            (
                "from pathlib import Path; import sys,json; brief=json.load(sys.stdin); "
                "p=Path('report.py');p.write_text(p.read_text().replace('str(count)','count'));print(brief['unit'])"
            ),
        ]
        outcome = run_once(self.rpc, self.repo, "codex", runner, ["implement"])
        self.assertEqual(outcome["status"], "completed", outcome)
        completed = self.rpc("run.get", {"run_id": run["run_id"]})
        self.assertEqual(completed["state"], "completed")
        self.assertNotEqual(completed["candidate"], self.base)
        self.assertEqual(git(self.repo, "rev-parse", "HEAD"), self.base)
        material = completed["material"]
        self.assertEqual(material["locator"]["kind"], "git_bundle")
        check = self.rpc("evidence.get", {"evidence_id": outcome["evidence_ids"][0]})[
            "check"
        ]
        self.assertEqual(
            (check["baseline"], check["verdict"], check["coverage"]),
            ("red", "pass", "preserved"),
        )
        self.assertEqual(len(check["artifact_ids"]), 2)
        self.start(mode="verify", verify_subject=material["subject"])
        grants = {
            "principals": {
                "verifier": {
                    "kinds": ["verify"],
                    "mediated": True,
                    "capabilities": ["cli-contract"],
                    "runtimes": ["codex"],
                }
            }
        }
        (self.root / "worker-grants.json").write_text(json.dumps(grants))
        actor = Registry(
            self.root,
            self.scope,
            "verifier",
            {
                "work.claim",
                "work.execute",
                "run.read",
                "run.input",
                "objective.read",
                "artifact.write",
                "artifact.read",
                "evidence.write",
                "producer:independent",
                "check:cli-contract",
            },
            repository=self.repo,
        )
        try:
            isolation.ensure_supported()
        except ValueError as error:
            with self.assertRaises(ValueError):
                run_once(
                    self.client(actor),
                    self.repo,
                    "codex",
                    kinds=["verify"],
                    mediated=True,
                )
            self.assertTrue(str(error))
            return
        result = run_once(
            self.client(actor), self.repo, "codex", kinds=["verify"], mediated=True
        )
        self.assertEqual(result["status"], "completed", result)
        independent = self.rpc(
            "evidence.get", {"evidence_id": result["evidence_ids"][0]}
        )
        self.assertEqual(independent["subject"], material["subject"])
        self.assertEqual(independent["issuer"], "verifier")
        with actor.transaction() as ctx:
            self.assertEqual(
                ctx.get("evidence-origin", independent["evidence_id"])["producer"],
                "independent",
            )

    def test_checkpoint_survives_pause_resume_and_fences_old_owner(self):
        run = self.start()
        request = {"kinds": ["implement"], "capabilities": ["runtime:codex"]}
        claim = self.rpc("work.claim", request, key="claim")["work"]
        proof = {k: claim["lease"][k] for k in ("work_id", "generation", "lease_id")}
        cp = {
            "sequence": 1,
            "phase": "investigated",
            "completed_steps": ["Found cause"],
            "remaining_steps": ["Fix"],
            "pending_check_ids": [],
            "artifact_ids": [],
            "base": self.base,
            "candidate": None,
        }
        self.rpc("work.renew", {"lease": proof, "checkpoint": cp}, key="cp")
        run = self.rpc("run.get", {"run_id": run["run_id"]})
        pause = self.rpc(
            "run.pause",
            {"run_id": run["run_id"], "reason": "Maintenance"},
            key="pause",
            version=run["version"],
        )
        with self.assertRaises(RPCError) as err:
            self.rpc("work.renew", {"lease": proof}, key="late")
        self.assertEqual(err.exception.code, "lease_lost")
        self.rpc(
            "run.resume",
            {"run_id": run["run_id"], "reason": "Ready"},
            key="resume",
            version=pause["version"],
        )
        next_claim = self.rpc("work.claim", request, key="reclaim")["work"]
        self.assertEqual(next_claim["resume_checkpoint"]["entry"], cp)
        self.assertEqual(next_claim["lease"]["generation"], 2)

    def test_terminal_verifies_original_revision_and_check_after_reconfiguration(self):
        from kiros import evidence

        origin = self.start()
        command = [
            sys.executable,
            "-c",
            "from pathlib import Path;p=Path('report.py');p.write_text(p.read_text().replace('str(count)','count'))",
        ]
        result = run_once(self.rpc, self.repo, "codex", command)
        self.assertEqual(result["status"], "completed", result)
        origin = self.rpc("run.get", {"run_id": origin["run_id"]})
        old_profile = json.loads(setup.load_inputs(self.repo, self.root)["profile"])
        expected_digest = evidence.definition_digest(old_profile, "cli-contract")
        # The current enrolled check deliberately fails. Historical evidence must come from the old driver.
        old_profile["capabilities"]["cli-contract"]["argv"] = [
            sys.executable,
            "-c",
            "raise SystemExit(92)",
        ]
        old_profile["checks"]["cli-contract"].pop("oracle", None)
        plan = setup.plan(
            self.repo, self.root, {**self.scope, "profile": old_profile}, adopt=True
        )
        setup.apply(self.repo, self.root, plan["plan"])
        oid = origin["objective_id"]
        old = self.rpc("objective.get", {"objective_id": oid})
        self.rpc(
            "objective.amend",
            {
                "objective_id": oid,
                "spec": {
                    **old["spec"],
                    "criteria": [{"id": "new", "description": "A new acceptance goal"}],
                },
            },
            key="amend",
            version=old["version"],
        )
        binary = Path(sys.executable).parent / "kiros"
        cli = [
            str(binary),
            "start",
            oid,
            "--verify",
            origin["run_id"],
            "--key",
            "recheck",
            "--allow-unpriced",
        ]
        verified = json.loads(subprocess.check_output(cli, cwd=self.repo))
        self.assertEqual(
            json.loads(subprocess.check_output(cli, cwd=self.repo)), verified
        )
        self.assertEqual(verified["objective_revision"], 1)
        self.assertNotEqual(
            verified["pins"]["profile_digest"], origin["pins"]["profile_digest"]
        )
        result = run_once(self.rpc, self.repo, "codex", kinds=["verify"])
        self.assertEqual(result["status"], "completed", result)
        records = [
            self.rpc("evidence.get", {"evidence_id": eid})
            for eid in result["evidence_ids"]
        ]
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["subject"], origin["material"]["subject"])
        self.assertEqual(records[0]["check"]["definition_digest"], expected_digest)
        self.assertEqual(records[0]["check"]["verdict"], "pass")

    def test_unrelated_root_check_runs_on_implementation_and_is_excluded_from_named_verification(
        self,
    ):
        profile = json.loads(setup.load_inputs(self.repo, self.root)["profile"])
        profile["capabilities"]["lint"] = {
            "argv": [sys.executable, "-c", "raise SystemExit(13)"],
            "cwd": ".",
            "timeout_seconds": 10,
            "environment": "isolated",
        }
        profile["checks"]["lint"] = {
            "driver": "lint",
            "required_producer": "assigned",
            "timeout_seconds": 10,
            "can_waive": False,
        }
        plan = setup.plan(self.repo, self.root, {"profile": profile}, adopt=True)
        setup.apply(self.repo, self.root, plan["plan"])
        origin = self.start(limits={"cost_limit_microusd": None, "repair_attempts": 0})
        implementation = run_once(
            self.rpc,
            self.repo,
            "codex",
            [
                sys.executable,
                "-c",
                "from pathlib import Path;p=Path('report.py');p.write_text(p.read_text().replace('str(count)','count'))",
            ],
        )
        self.assertEqual(implementation["status"], "failed", implementation)
        self.assertIn("Check lint", implementation["summary"])
        subject = self.rpc("run.get", {"run_id": origin["run_id"]})["material"][
            "subject"
        ]
        verify = self.start(mode="verify", verify_subject=subject)
        self.rpc(
            "run.plan",
            {
                "run_id": verify["run_id"],
                "reason": "Verify only the CLI contract",
                "units": [
                    {
                        "unit_id": "cli-only",
                        "kind": "verify",
                        "title": "Verify contract",
                        "depends_on": [],
                        "criterion_ids": ["cli-contract"],
                        "required_capabilities": ["cli-contract"],
                    }
                ],
            },
            key="plan",
            version=verify["version"],
        )
        result = run_once(self.rpc, self.repo, "codex", kinds=["verify"])
        self.assertEqual(result["status"], "completed", result)
        self.assertEqual(len(result["evidence_ids"]), 1)
        self.assertEqual(
            self.rpc("evidence.get", {"evidence_id": result["evidence_ids"][0]})[
                "check"
            ]["check_id"],
            "cli-contract",
        )
        with self.registry.transaction() as ctx:
            labels = [
                a["label"]
                for a in ctx.records("artifact")
                if a["run_id"] == verify["run_id"]
            ]
        self.assertNotIn("Check lint", labels)
        # A criterion can share an unrelated check's name. An explicit check assignment wins.
        from kiros.worker import checks_for

        chosen = list(
            checks_for(
                {
                    "kind": "review",
                    "capabilities": ["cli-contract"],
                    "criterion_ids": ["lint"],
                },
                profile,
            )
        )
        self.assertEqual(
            [(cid, criteria) for cid, _, _, criteria in chosen],
            [("cli-contract", ["lint"])],
        )

    def test_on_demand_baseline_export_requires_scope_visibility_capability_and_live_lease(
        self,
    ):
        run = self.start()
        item = self.rpc(
            "work.claim",
            {"kinds": ["implement"], "capabilities": ["runtime:codex"]},
            key="claim",
        )["work"]
        proof = {k: item["lease"][k] for k in ("work_id", "generation", "lease_id")}
        export = {"lease": proof, "export_baseline": True}
        grants = {"principals": {"local-owner": {"kinds": ["implement"]}}}
        (self.root / "worker-grants.json").write_text(json.dumps(grants))
        limited = self.client(
            Registry(
                self.root,
                self.scope,
                "local-owner",
                {"work.execute"},
                repository=self.repo,
            )
        )
        with self.assertRaises(RPCError) as forbidden:
            limited("work.renew", export, key="denied")
        self.assertEqual(forbidden.exception.code, "forbidden")
        with self.registry.transaction() as ctx:
            self.assertFalse(ctx.records("artifact"))
        with self.assertRaises(RPCError) as stale:
            self.rpc(
                "work.renew",
                {**export, "lease": {**proof, "generation": 2}},
                key="stale",
            )
        self.assertEqual(stale.exception.code, "lease_lost")
        receipt = self.rpc("work.renew", export, key="create")
        artifact_id = receipt["material"]["artifact_id"]
        with self.assertRaises(RPCError) as lost_capability:
            limited("work.renew", export, key="create")
        self.assertEqual(lost_capability.exception.code, "forbidden")
        self.assertEqual(
            self.rpc("work.renew", export, key="reuse")["material"]["artifact_id"],
            artifact_id,
        )
        with self.registry.transaction() as ctx:
            self.assertEqual(len(ctx.records("artifact")), 1)
            ctx.restrict("artifact", artifact_id, ["source-owner"])
        with self.assertRaises(RPCError) as concealed:
            self.rpc("work.renew", export, key="after-restriction")
        self.assertEqual(concealed.exception.code, "not_found")
        with self.assertRaises(RPCError) as replay:
            self.rpc("work.renew", export, key="create")
        self.assertEqual(replay.exception.code, "forbidden")
        with self.registry.transaction() as ctx:
            ctx.restrict("run", run["run_id"], ["source-owner"])
        with self.assertRaises(RPCError) as hidden:
            self.rpc("work.renew", export, key="hidden-run")
        self.assertEqual(hidden.exception.code, "not_found")

    def test_plan_rejects_cycle_and_unknown_price(self):
        run = self.start(limits={"cost_limit_microusd": 500})
        r = {"run_id": run["run_id"]}
        template = {
            "title": "Investigate",
            "kind": "investigate",
            "required_capabilities": [],
            "criterion_ids": [],
        }
        units = [
            dict(template, unit_id="a", depends_on=["b"]),
            dict(template, unit_id="b", depends_on=["a"]),
        ]
        with self.assertRaises(RPCError) as err:
            self.rpc(
                "run.plan",
                {**r, "units": units, "reason": "Split"},
                key="cycle",
                version=run["version"],
            )
        self.assertEqual(err.exception.code, "invalid_request")
        claim = self.rpc(
            "work.claim",
            {"kinds": ["implement"], "capabilities": ["runtime:codex"]},
            key="no-price",
        )
        self.assertIsNone(claim["work"])
        self.assertIn(
            "budget_unavailable", self.rpc("run.get", r)["progress"]["next_action"]
        )

    def test_provider_settlement_can_correct_a_worker_estimate(self):
        run = self.start(limits={"cost_limit_microusd": 500})
        (self.root / "worker-grants.json").write_text(
            json.dumps({"principals": {"local-owner": {"reservation_microusd": 400}}})
        )
        work = self.rpc(
            "work.claim",
            {"kinds": ["implement"], "capabilities": ["runtime:codex"]},
            key="claim",
        )["work"]
        lease = {k: work["lease"][k] for k in ("work_id", "generation", "lease_id")}
        estimate = {
            "sequence": 5,
            "elapsed_ms": 120,
            "cost_microusd": 250,
            "basis": "bounded_estimate",
            "input_tokens": 200,
            "output_tokens": 60,
        }
        self.rpc("work.renew", {"lease": lease, "usage": estimate}, key="estimate")
        settled = dict(estimate, sequence=1, basis="metered", cost_microusd=90)
        invoice = {
            "work_id": lease["work_id"],
            "generation": lease["generation"],
            "provider_receipt": "invoice-final",
            "usage": settled,
        }
        balance = self.rpc("usage.reconcile", invoice, key="settle")
        self.assertEqual(
            (balance["consumed_microusd"], balance["reserved_microusd"]), (90, 0)
        )
        self.rpc(
            "work.renew",
            {"lease": lease, "usage": dict(estimate, sequence=6)},
            key="late-reading",
        )
        self.assertEqual(
            self.rpc("run.get", {"run_id": run["run_id"]})["progress"]["budget"],
            balance,
        )
        self.assertEqual(
            self.rpc("usage.reconcile", invoice, key="settle-again"), balance
        )

    def test_child_budget_reservations_cancellation_and_late_usage(self):
        quota = {"cost_limit_microusd": 500}
        parent = self.start(limits=quota)
        child = self.start(limits=quota, parent_run_id=parent["run_id"])
        (self.root / "worker-grants.json").write_text(
            json.dumps({"principals": {"local-owner": {"reservation_microusd": 400}}})
        )
        req = {"kinds": ["implement"], "capabilities": ["runtime:codex"]}
        claim = self.rpc("work.claim", req, key="first")["work"]
        self.assertIsNotNone(claim)
        remaining = self.rpc("run.get", {"run_id": child["run_id"]})["progress"][
            "budget"
        ]["remaining_microusd"]
        self.assertEqual(remaining, 100)
        self.assertIsNone(self.rpc("work.claim", req, key="limited")["work"])
        # A parent state transition fences both generations, independently of creation order.
        fresh = self.rpc("run.get", {"run_id": parent["run_id"]})
        self.rpc(
            "run.cancel",
            {"run_id": parent["run_id"], "reason": "Stop this objective"},
            key="cancel",
            version=fresh["version"],
        )
        self.assertEqual(
            self.rpc("run.get", {"run_id": child["run_id"]})["state"], "cancelled"
        )
        proof = {k: claim["lease"][k] for k in ("work_id", "generation", "lease_id")}
        with self.assertRaises(RPCError) as stale:
            self.rpc("work.renew", {"lease": proof}, key="late")
        self.assertEqual(stale.exception.code, "lease_lost")
        usage = {
            "sequence": 1,
            "elapsed_ms": 125,
            "input_tokens": 10,
            "output_tokens": 5,
            "cost_microusd": 100,
            "basis": "metered",
        }
        rec = {
            "work_id": proof["work_id"],
            "generation": proof["generation"],
            "provider_receipt": "invoice-001",
            "usage": usage,
        }
        settled = self.rpc("usage.reconcile", rec, key="invoice")
        self.assertEqual(
            (settled["consumed_microusd"], settled["reserved_microusd"]), (100, 0)
        )
        self.assertEqual(settled, self.rpc("usage.reconcile", rec, key="duplicate"))
        with self.assertRaises(RPCError) as collision:
            self.rpc(
                "usage.reconcile",
                {**rec, "usage": {**usage, "cost_microusd": 120, "sequence": 2}},
                key="collision",
            )
        self.assertEqual(collision.exception.code, "usage_conflict")

    def test_failed_attempt_retries_once_and_does_not_ignore_a_dependency(self):
        run = self.start(limits={"cost_limit_microusd": None, "repair_attempts": 1})
        req = {"kinds": ["implement"], "capabilities": ["runtime:codex"]}
        summary = {
            "summary": "Reproducible failure",
            "outcome": "failed",
            "usage": {
                "sequence": 1,
                "elapsed_ms": 1,
                "input_tokens": None,
                "output_tokens": None,
                "cost_microusd": None,
                "basis": "unpriced",
            },
        }
        for gen in (1, 2):
            work = self.rpc("work.claim", req, key="claim-" + str(gen))["work"]
            self.assertEqual(work["lease"]["generation"], gen)
            if gen == 2:
                self.assertEqual(
                    work["last_failure"],
                    {"summary": "Reproducible failure", "evidence_ids": []},
                )
            proof = {k: work["lease"][k] for k in ("work_id", "generation", "lease_id")}
            self.rpc("work.finish", dict(summary, lease=proof), key="fail-" + str(gen))
        self.assertEqual(
            self.rpc("run.get", {"run_id": run["run_id"]})["state"], "failed"
        )
        parent = self.obj["objective_id"]
        obj = self.rpc(
            "objective.submit",
            {"spec": dict(self.obj["spec"], depends_on=[parent])},
            key="child-objective",
        )
        self.obj = obj
        child = self.start()
        self.assertIsNone(self.rpc("work.claim", req, key="dependency")["work"])
        self.assertIn(
            "dependency_pending",
            self.rpc("run.get", {"run_id": child["run_id"]})["reason"],
        )

    def test_expired_generation_resumes_saved_candidate_without_repeating_agent_command(
        self,
    ):
        from kiros import execution

        run = self.start()
        source = (
            "from pathlib import Path; import sys,json; brief=json.load(sys.stdin); "
            "assert (Path(brief['pinned_pack_directory'])/'cli-contract/playbooks/cli-contract.md').is_file();"
            "p=Path('report.py');p.write_text(p.read_text().replace('str(count)','count'))"
        )

        def interrupted(method, p, key=None, version=None):
            if method == "work.finish":
                raise ConnectionError("simulated host termination before finish")
            return self.rpc(method, p, key=key, version=version)

        try:
            isolation.ensure_supported()
            mediated = True
        except ValueError:
            mediated = False
        with self.assertRaisesRegex(ConnectionError, "simulated host termination"):
            run_once(
                interrupted,
                self.repo,
                "codex",
                [sys.executable, "-c", source],
                ["implement"],
                mediated=mediated,
            )
        pinned = self.rpc("run.get", {"run_id": run["run_id"]})["candidate"]
        self.assertIsNotNone(pinned)
        with self.registry.transaction() as ctx:
            data = execution.state(ctx, run["run_id"])
            data["leases"]["main"]["expires_at"] = "2000-01-01T00:00:00Z"
            execution.store(ctx, run["run_id"], data)
        second = run_once(
            self.rpc,
            self.repo,
            "codex",
            [sys.executable, "-c", "raise SystemExit(75)"],
            ["implement"],
            mediated=mediated,
        )
        self.assertEqual(second["status"], "completed", second)
        self.assertEqual(
            self.rpc("run.get", {"run_id": run["run_id"]})["candidate"], pinned
        )
        history = self.rpc("work.history", {"run_id": run["run_id"]})["items"]
        self.assertEqual([a["state"] for a in history], ["expired", "completed"])

    def test_codex_final_response_is_separate_from_process_trace(self):
        from kiros import artifacts

        run = self.start()
        folder = self.repo.parent / "test-bin"
        folder.mkdir()
        provider = folder / "codex"
        provider.write_text("""#!/usr/bin/env python3
from pathlib import Path
import sys
final=Path(sys.argv[sys.argv.index('--output-last-message')+1])
assert Path.cwd() not in final.parents
p=Path('report.py')
p.write_text(p.read_text().replace('str(count)','count'))
final.write_text('The CLI now returns the integer count and preserves its text output.')
print('internal command trace for fixture')
print('additional diagnostic',file=sys.stderr)
""")
        provider.chmod(0o755)
        with patch.dict(
            os.environ, {"PATH": str(folder) + os.pathsep + os.environ["PATH"]}
        ):
            outcome = run_once(self.rpc, self.repo, "codex", kinds=["implement"])
        self.assertEqual(outcome["status"], "completed", outcome)
        final = self.rpc("run.get", {"run_id": run["run_id"]})["outcome"]
        self.assertEqual(
            final["summary"],
            "The CLI now returns the integer count and preserves its text output.",
        )
        with self.registry.transaction() as ctx:
            logs = {
                ctx.get("artifact", aid)["label"]: artifacts.read_bytes(ctx, aid)
                for aid in final["artifact_ids"]
            }
        self.assertIn(b"internal command trace", logs["Agent output"])
        self.assertEqual(logs["Codex final message"].decode(), final["summary"])

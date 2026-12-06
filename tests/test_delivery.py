import base64
import copy
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from kiros import (
    artifacts,
    delivery,
    delivery_policy,
    evidence,
    execution,
    git_material,
    providers,
)
from kiros.core import Registry, RPCError, protocol
from kiros.paths import DATA, digest, encode


class DeliveryTest(unittest.TestCase):
    def setUp(self):
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        self.root = Path(td.name) / "state"
        self.repo = Path(td.name) / "project"
        self.repo.mkdir()
        self.git("init", "-q")
        (self.repo / "report").write_text("old\n")
        self.commit()
        self.base = self.git("rev-parse", "HEAD").decode().strip()
        (self.repo / "report").write_text("new\n")
        (self.repo / "blob").write_bytes(b"\x00\xff")
        self.commit()
        self.candidate = self.git("rev-parse", "HEAD").decode().strip()
        self.scope = {"workspace_id": "ws", "repository_id": "repo"}
        self.grants = {
            "owner": {"*"},
            "reader": {"artifact.read"},
            "ci": {
                "producer:independent",
                "check:contract",
                "evidence.write",
                "artifact.write",
                "artifact.read",
            },
            "reviewer": {"role:maintainer", "decision.resolve"},
            "broker": {"delivery.dispatch"},
        }
        self.reg = self.registry("owner")
        self.profile = (
            json.loads((DATA / "examples/pack/profile.json").read_bytes())
            if (DATA / "examples/pack/profile.json").exists()
            else json.loads(
                (
                    Path(__file__).resolve().parents[1] / "examples/pack/profile.json"
                ).read_bytes()
            )
        )
        self.profile["rules"] = {}
        self.profile["checks"]["contract"] = self.profile["checks"].pop("cli-contract")
        self.policy = {
            "rules": {},
            "allowed_actions": ["patch", "pull_request", "merge", "deploy", "rollback"],
            "approval_max_age_seconds": 3600,
            "evidence_max_age_seconds": 3600,
        }
        self.lock = {"version": 2, "packs": []}
        self.install()
        examples = json.loads((DATA / "contracts/protocol-examples.json").read_bytes())[
            "calls"
        ]
        r = copy.deepcopy(examples["run.get"]["response"]["result"])
        r.update(
            run_id="r",
            objective_id="o",
            objective_revision=1,
            version=1,
            base=self.base,
            candidate=self.candidate,
            pins=self.pins,
            state="running",
            target={"kind": "checkout", "id": "local"},
            delivery_ceiling="patch",
        )
        self.subject = evidence.subject_of(r)
        self.binding = {
            "subject": self.subject,
            "action": "patch",
            "target": r["target"],
            "evidence_ids": [],
            "policy_digest": self.pins["policy_digest"],
        }
        with self.reg.transaction() as c:
            c.put(
                "objective",
                "o",
                {
                    "objective_id": "o",
                    "objective_revision": 1,
                    "version": 1,
                    "spec": {
                        "criteria": [{"id": "fix", "description": "Change"}],
                        "delivery_ceiling": "patch",
                    },
                },
            )
            c.put("run", "r", r)
            execution.store(
                c,
                "r",
                {
                    "inputs": self.inputs,
                    "authors": {self.candidate: "implementer"},
                    "units": [],
                    "materials": {},
                },
            )

    def registry(self, who):
        return Registry(
            self.root,
            self.scope,
            who,
            self.grants[who],
            repository=self.repo,
            authority=lambda p: self.grants.get(p, set()),
        )

    def install(self):
        self.inputs = {
            k: encode(v).decode()
            for k, v in [
                ("profile", self.profile),
                ("policy", self.policy),
                ("lock", self.lock),
            ]
        }
        self.pins = {k + "_digest": digest(v.encode()) for k, v in self.inputs.items()}
        idir = self.root / "inputs"
        idir.mkdir(exist_ok=True)
        for k, v in self.inputs.items():
            (idir / self.pins[k + "_digest"][7:]).write_text(v)
        (self.root / "install.json").write_text(
            json.dumps({"pins": {k: self.pins[k + "_digest"] for k in self.inputs}})
        )

    def require_proof(self):
        self.profile["rules"] = {
            "rule": {
                "actions": ["patch"],
                "paths": ["report"],
                "checks": ["contract"],
                "approvals": 1,
                "roles": ["maintainer"],
                "distinct_from_author": True,
            }
        }
        self.install()
        self.binding["subject"]["pins"] = self.pins
        self.binding["policy_digest"] = self.pins["policy_digest"]
        with self.reg.transaction() as c:
            run = c.get("run", "r")
            run["pins"] = self.pins
            c.put("run", "r", run)
            s = execution.state(c, "r")
            s["inputs"] = self.inputs
            execution.store(c, "r", s)

    def git(self, *args, **kwargs):
        return subprocess.run(
            [
                "git",
                "-c",
                "core.hooksPath=/dev/null",
                "-c",
                "user.name=Fixture",
                "-c",
                "user.email=test@example.invalid",
                "-c",
                "commit.gpgsign=false",
                *args,
            ],
            cwd=self.repo,
            capture_output=True,
            check=True,
            **kwargs,
        ).stdout

    def commit(self):
        self.git("add", ".")
        self.git("commit", "-qm", "fixture")

    def call(self, method, params, who="owner", version=None, error=None):
        req = {
            "version": 2,
            "request_id": "q" + uuid4().hex,
            "scope": self.scope,
            "method": method,
            "params": params,
        }
        if protocol()["x-methods"][method]["write"]:
            req["idempotency_key"] = "k" + uuid4().hex
        if version is not None:
            req["expected_version"] = version
        reply = self.registry(who).rpc(req)
        if error:
            self.assertEqual(reply.get("error", {}).get("code"), error, reply)
            return None
        self.assertIn("result", reply, reply)
        return reply["result"]

    def test_private_retained_refs_require_run_material(self):
        with self.reg.transaction() as ctx:
            run = ctx.get("run", "r")
            self.assertEqual(
                git_material.accept(ctx, run, self.candidate, None)["state"],
                "available",
            )
            self.git(
                "update-ref", "refs/kiros/retained/other-run/candidate", self.candidate
            )
            self.git("reset", "--hard", self.base)
            with self.assertRaises(RPCError) as denied:
                git_material.accept(ctx, run, self.candidate, None)
            self.assertEqual(denied.exception.code, "material_unavailable")

    def test_preview_reads_only_an_authorized_subject(self):
        binding = dict(self.binding, subject=dict(self.subject, candidate=self.base))
        with patch("kiros.delivery_policy.changed_paths") as read_paths:
            result = self.call(
                "delivery.evaluate", {"binding": binding, "decision_ids": []}
            )
        read_paths.assert_not_called()
        self.assertFalse(result["eligible"])
        self.assertEqual([x["code"] for x in result["reasons"]], ["stale_subject"])
        self.assertEqual(result["required_checks"], [])

    def test_patch_replay_and_cancel_after_send(self):
        args = {"binding": self.binding, "decision_ids": []}
        d = self.call("delivery.request", args, version=1)
        again = self.call("delivery.request", args, version=2)
        self.assertEqual(d["delivery_id"], again["delivery_id"])
        did = d["delivery_id"]
        with self.registry("broker").transaction() as c:
            plan = delivery.prepare_dispatch(c, did)
        observed = providers.perform(plan)
        self.assertIn("GIT binary patch", observed["patch"].decode())
        self.assertEqual(
            self.call(
                "delivery.cancel", {"delivery_id": did, "reason": "stop"}, version=2
            )["state"],
            "reconciling",
        )
        with self.registry("broker").transaction() as c:
            done = delivery.complete_dispatch(c, did, observed)
        self.assertEqual(done["state"], "succeeded")
        aid = done["receipt"]["patch_artifact_id"]
        opened = self.call("artifact.open", {"artifact_id": aid})
        with self.reg.transaction() as c:
            patch_bytes = artifacts.read_handle(c, opened["url"].rsplit("/", 1)[1])
            self.assertEqual(patch_bytes, observed["patch"])
        self.git("checkout", "-q", "--detach", self.base)
        self.git("apply", "--index", "-", input=patch_bytes)
        self.assertEqual(
            self.git("write-tree"), self.git("rev-parse", self.candidate + "^{tree}")
        )

    def test_revoke_requestor_before_dispatch(self):
        d = self.call(
            "delivery.request", {"binding": self.binding, "decision_ids": []}, version=1
        )
        self.grants["owner"] = set()
        with self.registry("broker").transaction() as c:
            plan = delivery.prepare_dispatch(c, d["delivery_id"])
        self.assertTrue(plan["terminal"])
        self.assertEqual(providers.perform(plan)["state"], "cancelled")

    def test_artifact_stage_scope_revocation_and_expiry(self):
        data = b"evidence"
        p = {
            "run_id": "r",
            "bytes": len(data),
            "sha256": digest(data),
            "media_type": "text/plain",
            "label": "trace",
        }
        self.call(
            "artifact.put",
            dict(p, data_base64=base64.b64encode(b"wrong").decode()),
            error="digest_mismatch",
        )
        stage = self.call("artifact.begin", p)
        uid = stage["upload_id"]
        self.call("artifact.complete", {"upload_id": uid}, error="upload_incomplete")
        with self.registry("ci").transaction() as c, self.assertRaises(RPCError):
            artifacts.write_upload(c, uid, data, stage["headers"])
        with self.reg.transaction() as c:
            artifacts.write_upload(c, uid, data, stage["headers"])
            artifacts.write_upload(c, uid, data, stage["headers"])
        art = self.call("artifact.complete", {"upload_id": uid})
        url = self.call("artifact.open", {"artifact_id": art["artifact_id"]}, "reader")[
            "url"
        ]
        token = url.rsplit("/", 1)[1]
        with self.registry("reader").transaction() as c:
            self.assertEqual(artifacts.read_handle(c, token), data)
        with self.reg.transaction() as c, self.assertRaises(RPCError):
            artifacts.read_handle(c, token)
        with self.registry("reader").transaction() as c, self.assertRaises(RPCError):
            c.now = "2099-01-01T00:00:00Z"
            artifacts.read_handle(c, token)
        self.call(
            "artifact.revoke",
            {"artifact_id": art["artifact_id"], "reason": "expired access"},
            version=1,
        )
        with self.registry("reader").transaction() as c, self.assertRaises(RPCError):
            artifacts.read_handle(c, token)

    def test_independent_proof_conflict_approval_and_revocation(self):
        self.require_proof()
        check = {
            "check_id": "contract",
            "definition_digest": evidence.definition_digest(self.profile, "contract"),
            "criterion_id": "fix",
            "expected": "integer",
            "observed": "integer",
            "verdict": "pass",
            "baseline": "red",
            "replay": "make verify",
            "environment": "isolated",
            "artifact_ids": [],
        }
        self.call("evidence.record", {"subject": self.subject, "check": check})
        args = {"binding": self.binding, "decision_ids": []}
        preview = self.call("delivery.evaluate", args)
        self.assertFalse(preview["eligible"])
        self.assertIn("check_missing", {x["code"] for x in preview["reasons"]})
        ci = self.call(
            "evidence.record", {"subject": self.subject, "check": check}, "ci"
        )
        bad = self.call(
            "evidence.record",
            {"subject": self.subject, "check": dict(check, verdict="fail")},
            "ci",
        )
        preview = self.call(
            "delivery.evaluate",
            {
                "binding": dict(self.binding, evidence_ids=[ci["evidence_id"]]),
                "decision_ids": [],
            },
        )
        self.assertIn("check_conflict", {r["code"] for r in preview["reasons"]})
        self.call(
            "evidence.record",
            {"subject": self.subject, "check": check, "supersedes": bad["evidence_id"]},
            "ci",
        )
        preview = self.call("delivery.evaluate", args)
        args["binding"] = preview["binding"]
        until = artifacts.timestamp(
            artifacts.instant(preview["evaluated_at"]) + artifacts.timedelta(minutes=5)
        )
        decision = self.call(
            "decision.request",
            {
                "run_id": "r",
                "purpose": "delivery",
                "question": "Publish this patch?",
                "expires_at": until,
                "binding": args["binding"],
            },
        )
        self.call(
            "decision.resolve",
            {
                "decision_id": decision["decision_id"],
                "answer": "approve",
                "justification": "Observed the contract pass",
            },
            "reviewer",
            1,
        )
        args["decision_ids"] = [decision["decision_id"]]
        self.assertTrue(self.call("delivery.evaluate", args)["eligible"])
        self.grants["reviewer"] = set()
        self.call("delivery.request", args, version=1, error="approval_required")

    def test_path_contract(self):
        vectors = json.loads((DATA / "contracts/policy-vectors.json").read_bytes())
        self.assertEqual(
            [delivery_policy.matches(g, p) for g, p, _ in vectors["path_cases"]],
            [v for _, _, v in vectors["path_cases"]],
        )

    def test_controlled_provider_compares_environment_and_reconciles(self):
        def plan(did, digest_value, current, action="deploy", lookup=False):
            b = {
                "action": action,
                "target": {"id": "stage"},
                "from_deployment_id": current,
                "release_digest": digest(digest_value.encode()),
            }
            return {
                "root": str(self.root),
                "scope": self.scope,
                "delivery": {"delivery_id": did, "binding": b},
                "lookup_only": lookup,
                "release_bytes": digest_value.encode(),
            }

        first = providers.perform(plan("one", "a", None))
        self.assertEqual(first["state"], "succeeded")
        self.assertEqual(providers.perform(plan("one", "a", None, lookup=True)), first)
        self.assertEqual(providers.perform(plan("two", "b", None))["state"], "failed")
        self.assertEqual(
            providers.perform(plan("two", "b", "release-one"))["state"], "succeeded"
        )
        self.assertEqual(
            providers.perform(plan("three", "c", "release-two", "rollback"))["state"],
            "failed",
        )
        self.assertEqual(
            providers.perform(plan("four", "a", "release-two", "rollback"))["state"],
            "succeeded",
        )

        deployment, content_digest, body = providers.read_environment(
            self.root, self.scope, "stage"
        )
        self.assertEqual(
            (deployment, content_digest, body), ("release-four", digest(b"a"), b"a")
        )

    def test_github_merge_unsafe_writer_never_sends(self):
        (self.root / "providers.json").write_text(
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
        pr = {
            "number": 1,
            "head": {"sha": self.candidate, "repo": {"full_name": "team/fixture"}},
            "base": {"ref": "main"},
            "body": "<!-- kiros:scope:" + self.candidate + " -->",
            "merged": False,
            "draft": False,
        }

        def gh(method, path, body=None):
            self.assertEqual(method, "GET")
            return (
                [pr]
                if "?" in path
                else {"restrictions": {"apps": []}}
                if path.endswith("/protection")
                else {"object": {"sha": self.base}}
                if "/git/ref/" in path
                else pr
            )

        b = {
            "action": "merge",
            "target": {"id": "main"},
            "subject": self.subject,
            "expected_target_revision": self.base,
        }
        plan = {
            "scope_key": "scope",
            "scope": self.scope,
            "root": str(self.root),
            "delivery": {"delivery_id": "dl", "binding": b},
            "lookup_only": False,
        }
        with patch.object(providers, "_gh", side_effect=gh):
            self.assertEqual(providers.perform(plan)["state"], "failed")

    def test_external_adapter_binding_recovers_ambiguous_send(self):
        import sys

        adapter_dir = self.root / "adapters"
        adapter_dir.mkdir()
        program = self.root / "fixture-provider"
        log = self.root / "actual-operations"
        # The provider records its external write, then the delivery process loses the reply.
        program.write_text(
            "#!"
            + sys.executable
            + "\n"
            + """import json, sys
from pathlib import Path
q=json.load(sys.stdin); log=Path(sys.argv[1]); operation=q['operation']
with log.open('a') as f: f.write(operation+'\\n')
if operation=='send': sys.exit(7)
r={'effect_key':q['effect_key'],'provider':'fixture','provider_receipt':'pr-9','result_ref':'fixture://pulls/9','action':'pull_request','observed_at':'2026-12-06T09:00:00Z','pull_request_id':'9','observed_revision':q['binding']['subject']['candidate']}
print(json.dumps({'binding':q['binding'],'effect_key':q['effect_key'],'state':'succeeded','receipt':r}))
"""
        )
        program.chmod(0o700)
        target = {"kind": "branch", "id": "main"}
        template = {
            "role": "delivery",
            "scope": self.scope,
            "provider": "fixture",
            "provider_identity_ref": "service:fixture",
            "argv": [str(program), str(log)],
            "executable_sha256": digest(program.read_bytes()),
            "host_capabilities": ["reserve", "compare", "correlate", "lookup"],
            "actions": ["pull_request"],
            "targets": [target],
        }
        for name in ["alpha", "beta"]:
            (adapter_dir / (name + ".json")).write_text(
                json.dumps(dict(template, id=name))
            )
        self.assertIsNone(
            providers.destination_config(self.root, "pull_request", target, self.scope)
        )
        (self.root / "providers.json").write_text(
            json.dumps({"routes": {"pull_request/branch/main": "alpha"}})
        )
        with self.reg.transaction() as c:
            r = c.get("run", "r")
            r.update(target=target, delivery_ceiling="pull_request")
            c.put("run", "r", r)
            o = c.get("objective", "o")
            o["spec"]["delivery_ceiling"] = "pull_request"
            c.put("objective", "o", o)
        b = dict(
            self.binding,
            action="pull_request",
            target=target,
            expected_target_revision=self.base,
        )
        d = self.call("delivery.request", {"binding": b, "decision_ids": []}, version=1)
        with self.reg.transaction() as c:
            plan = delivery.prepare_dispatch(c, d["delivery_id"])
        with self.reg.transaction() as c:
            unknown = delivery.complete_dispatch(
                c, d["delivery_id"], providers.perform(plan)
            )
        self.assertEqual(unknown["state"], "reconciling")
        # Change the active routing selection. The original effect must still reconcile with alpha.
        (self.root / "providers.json").write_text(
            json.dumps({"routes": {"pull_request/branch/main": "beta"}})
        )
        (adapter_dir / "alpha.json").unlink()
        with self.reg.transaction() as c:
            again = delivery.prepare_dispatch(c, d["delivery_id"])
        self.assertEqual(again["provider_config"]["id"], "alpha")
        self.assertTrue(again["lookup_only"])
        with self.reg.transaction() as c:
            done = delivery.complete_dispatch(
                c, d["delivery_id"], providers.perform(again)
            )
        self.assertEqual(done["receipt"]["pull_request_id"], "9")
        self.assertEqual(log.read_text().splitlines(), ["send", "lookup"])

    def test_github_merge_lost_ack_reconciles_exact_commit(self):
        gh = {
            "repository": "team/fixture",
            "branches": ["main"],
            "guarded_merge": {"main": "kiros"},
        }
        candidate = self.candidate
        base = self.base
        merged = "c" * 40
        pr = {
            "number": 1,
            "head": {"sha": candidate, "repo": {"full_name": "team/fixture"}},
            "base": {"ref": "main"},
            "body": "<!-- kiros:scope:" + candidate + " -->",
            "merged": False,
            "draft": False,
            "html_url": "https://github.com/team/fixture/pull/1",
        }
        writes = []

        def api(method, path, body=None):
            if method == "PUT":
                self.assertEqual(body, {"sha": candidate, "merge_method": "merge"})
                writes.append(path)
                pr.update(
                    merged=True,
                    merge_commit_sha=merged,
                    merged_by={"login": "kiros[bot]"},
                )
                raise RuntimeError("lost the reply")
            if "?" in path:
                return [pr]
            if path.endswith("/protection"):
                return {
                    "restrictions": {"apps": [{"slug": "kiros"}]},
                    "enforce_admins": {"enabled": True},
                }
            if "/git/ref/" in path:
                return {"object": {"sha": base}}
            if "/git/commits/" in path:
                return {"parents": [{"sha": base}, {"sha": candidate}]}
            return pr

        plan = {
            "scope_key": "scope",
            "scope": self.scope,
            "root": str(self.root),
            "provider_config": gh,
            "delivery": {
                "delivery_id": "dl",
                "binding": {
                    "action": "merge",
                    "target": {"id": "main"},
                    "subject": self.subject,
                    "expected_target_revision": base,
                },
            },
            "lookup_only": False,
        }
        with patch.object(providers, "_gh", side_effect=api):
            self.assertEqual(providers.perform(plan)["state"], "reconciling")
            again = providers.perform(dict(plan, lookup_only=True))
            self.assertEqual(again["receipt"]["observed_revision"], merged)
            self.assertEqual(len(writes), 1)

    def test_unsent_github_merge_rechecks_authorization_or_honors_cancel(self):
        did = "merge"
        observation = {
            "state": "deferred",
            "reason": "Another target effect is under reconciliation.",
        }
        with self.reg.transaction() as c:
            c.put(
                "delivery",
                did,
                {
                    "delivery_id": did,
                    "state": "executing",
                    "version": 1,
                    "binding": dict(self.binding, action="merge"),
                    "decision_ids": [],
                },
            )
            c.put(
                "delivery-origin",
                did,
                {
                    "version": 1,
                    "principal": "owner",
                    "provider_config": {"id": "github"},
                },
            )
            waiting = delivery.complete_dispatch(c, did, observation)
            self.assertEqual(waiting["state"], "requested")
            stale_lookup = delivery.complete_dispatch(c, did, {"state": "reconciling"})
            self.assertEqual(stale_lookup, waiting)
            self.grants["owner"] = set()
            with patch.object(
                delivery_policy,
                "evaluate",
                return_value={"eligible": False, "reasons": []},
            ):
                plan = delivery.prepare_dispatch(c, did)
            self.assertTrue(plan["terminal"])
            self.assertEqual(plan["delivery"]["state"], "cancelled")
            c.put("delivery", did, dict(waiting, state="reconciling", version=5))
            origin = c.get("delivery-origin", did)
            c.put(
                "delivery-origin", did, dict(origin, cancel_requested=True, version=2)
            )
            self.assertEqual(
                delivery.complete_dispatch(c, did, observation)["state"], "cancelled"
            )

    def test_expiry_collection_preserves_material_and_audit(self):
        blob = b"fixture bundle"
        meta = {
            "run_id": "r",
            "bytes": len(blob),
            "sha256": digest(blob),
            "media_type": "application/octet-stream",
            "label": "bundle",
        }
        art = self.call(
            "artifact.put", dict(meta, data_base64=base64.b64encode(blob).decode())
        )
        aid = art["artifact_id"]
        up = self.call("artifact.begin", meta)
        with self.reg.transaction() as c:
            artifacts.write_upload(c, up["upload_id"], blob, up["headers"])
            mat = {
                "subject": self.subject,
                "state": "available",
                "locator": {
                    "kind": "git_bundle",
                    "artifact_id": aid,
                    "digest": digest(blob),
                },
            }
            state = execution.state(c, "r")
            state["materials"][self.candidate] = mat
            execution.store(c, "r", state)
            c.now = "2099-01-01T00:00:00Z"
            first = artifacts.collect(c, limit=1)
            second = artifacts.collect(c, limit=1)
            self.assertEqual(
                first["bytes_removed"] + second["bytes_removed"], 2 * len(blob)
            )
            self.assertEqual(artifacts.collect(c)["bytes_removed"], 0)
            self.assertEqual(artifacts.get_artifact(c, aid)["state"], "expired")
            self.assertEqual(
                execution.state(c, "r")["materials"][self.candidate]["locator"],
                {
                    "kind": "repository_object",
                    "binding_id": "repo",
                    "oid": self.candidate,
                },
            )
            self.assertIsNone(artifacts._bytes(c, aid))
            self.assertTrue(c.get("upload", up["upload_id"])["collected"])

    def test_restricted_live_bundle_stays_private_after_collection(self):
        blob = b"restricted input"
        meta = {
            "run_id": "r",
            "bytes": len(blob),
            "sha256": digest(blob),
            "media_type": "application/octet-stream",
            "label": "bundle",
        }
        art = self.call(
            "artifact.put", dict(meta, data_base64=base64.b64encode(blob).decode())
        )
        aid = art["artifact_id"]
        with self.reg.transaction() as c:
            c.restrict("artifact", aid, ["owner"])
            state = execution.state(c, "r")
            state["materials"][self.candidate] = {
                "subject": self.subject,
                "state": "available",
                "locator": {
                    "kind": "git_bundle",
                    "artifact_id": aid,
                    "digest": digest(blob),
                },
            }
            execution.store(c, "r", state)
            c.now = "2099-01-01T00:00:00Z"
            artifacts.collect(c)
            fresh = execution.state(c, "r")["materials"][self.candidate]["locator"][
                "artifact_id"
            ]
            self.assertNotEqual(aid, fresh)
            self.assertEqual(artifacts.read_bytes(c, fresh), blob)
        self.call(
            "artifact.get", {"artifact_id": fresh}, who="reader", error="not_found"
        )

    def test_oversized_patch_returns_a_definitive_failure(self):
        d = self.call(
            "delivery.request", {"binding": self.binding, "decision_ids": []}, version=1
        )
        with self.reg.transaction() as c:
            plan = delivery.prepare_dispatch(c, d["delivery_id"])
        with patch.object(artifacts, "MAX_BYTES", 1):
            observed = providers.perform(plan)
        self.assertEqual(observed["state"], "failed")
        with self.reg.transaction() as c:
            self.assertEqual(
                delivery.complete_dispatch(c, d["delivery_id"], observed)["state"],
                "failed",
            )
            self.assertFalse(c.records("artifact"))

    def test_cross_kind_target_is_denied_even_with_matching_grants(self):
        (self.root / "providers.json").write_text(
            json.dumps({"environments": ["stage"]})
        )
        self.profile["allowed_actions"].append("deploy")
        self.install()
        self.binding["subject"]["pins"] = self.pins
        with self.reg.transaction() as c:
            r = c.get("run", "r")
            r.update(delivery_ceiling="deploy", pins=self.pins)
            c.put("run", "r", r)
            o = c.get("objective", "o")
            o["spec"]["delivery_ceiling"] = "deploy"
            c.put("objective", "o", o)
            state = execution.state(c, "r")
            state["inputs"] = self.inputs
            execution.store(c, "r", state)
        b = dict(
            self.binding,
            action="deploy",
            policy_digest=self.pins["policy_digest"],
            target={"kind": "environment", "id": "stage"},
            release_digest=digest(b"build"),
            from_deployment_id=None,
        )
        result = self.call("delivery.evaluate", {"binding": b, "decision_ids": []})
        self.assertIn("scope_denied", [r["code"] for r in result["reasons"]])
        self.call(
            "delivery.request",
            {"binding": b, "decision_ids": []},
            version=1,
            error="policy_denied",
        )

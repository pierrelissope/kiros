"""Drive the installed public interface from an independent repository and process."""

import hashlib
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

from kiros import cli, setup
from kiros.host import Service
from kiros.paths import DATA, encode, state_root


class TerminalWorkflow(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name).resolve()
        self.repo = self.directory / "reports"
        self.repo.mkdir()
        env = patch.dict(os.environ, {"KIROS_HOME": str(self.directory / "home")})
        env.start()
        self.addCleanup(env.stop)
        self.git("init", "-b", "main")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@localhost")
        (self.repo / "report.py").write_text("print('before')\n")
        self.git("add", "report.py")
        self.git("commit", "-qm", "fixture")
        self.root = state_root(self.repo)
        self.cli = str(Path(sys.executable).parent / "kiros")

    def git(self, *args, repo=None):
        return subprocess.run(
            ["git", "-C", str(repo or self.repo), *args],
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()

    def cmd(self, *args, repo=None, ok=True, env=None):
        result = subprocess.run(
            [self.cli, *args],
            cwd=repo or self.repo,
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
        if ok:
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
        return json.loads(result.stdout) if result.stdout else result.stderr

    def install(self, choices=None, repo=None, root=None):
        repo = repo or self.repo
        root = root or self.root
        choices = {
            "runtimes": ["command"],
            "workspace_id": "team",
            "repository_id": "reports",
            **(choices or {}),
        }
        path = self.directory / "choices.json"
        path.write_bytes(encode(choices))
        plan = self.cmd("setup", "plan", "--choices", str(path), repo=repo)
        self.assertFalse((repo / ".kiros").exists())
        self.cmd("setup", "apply", "--plan", plan["plan"], repo=repo)
        self.assertEqual(
            self.cmd("setup", "apply", "--plan", plan["plan"], repo=repo)["updated"], []
        )
        return setup.installed(root)["binding"]

    def test_setup_in_terminal_previews_and_requires_confirmation(self):
        class Terminal(io.StringIO):
            def isatty(self):
                return True

        def terminal(*args, answer=""):
            output = Terminal()
            with (
                patch.object(cli, "repository", return_value=self.repo),
                patch.object(sys, "argv", ["kiros", *args]),
                patch.object(sys, "stdin", Terminal(answer)),
                patch.object(sys, "stdout", output),
            ):
                code = cli.main()
            self.assertEqual(code, 0, output.getvalue())
            return output.getvalue()

        preview = terminal("setup", "plan")
        self.assertIn("Add .kiros/profile.json", preview)
        machine_plan = self.cmd("setup", "plan", "--json")
        self.assertIn(f"kiros setup apply --plan {machine_plan['plan']}", preview)

        cancelled = terminal("setup", answer="\n")
        self.assertIn("Apply this plan? [y/N]", cancelled)
        self.assertIn("Setup cancelled", cancelled)
        self.assertFalse((self.repo / ".kiros/profile.json").exists())

        applied = terminal("setup", answer="y\n")
        self.assertIn("Kiros is connected (local)", applied)
        self.assertIn("use kiros-work", applied)
        self.assertTrue((self.repo / ".kiros/profile.json").exists())
        self.assertEqual(setup.installed(self.root)["plan"], machine_plan["plan"])
        self.assertIn("Kiros is connected", terminal("doctor"))
        self.assertEqual(self.cmd("doctor", "--json")["binding"]["state"], "local")

    def ship(self, repo=None, env=None, ceiling="patch", target=()):
        opts = {"repo": repo, "env": env}
        objective = self.cmd(
            "submit",
            "Fix the report value",
            "--scope",
            "report.py",
            "--accept",
            "Print after",
            "--ceiling",
            ceiling,
            **opts,
        )
        run = self.cmd(
            "start", objective["objective_id"], "--allow-unpriced", *target, **opts
        )
        result = self.cmd(
            "worker",
            "once",
            "--runtime",
            "command",
            "--",
            sys.executable,
            "-c",
            """from pathlib import Path
p=Path("report.py")
p.write_text(p.read_text().replace("before","after"))
print("Updated report")""",
            **opts,
        )
        self.assertTrue(result["worked"], result)
        completed = self.cmd(
            "run", "get", "--params", json.dumps({"run_id": run["run_id"]}), **opts
        )
        self.assertEqual(completed["state"], "completed", completed)
        return run["run_id"]

    def test_selects_an_installed_route_for_a_french_request(self):
        self.install()
        catalog = self.cmd("playbooks")
        self.assertIn("Match the task", catalog["pstack_routing"])
        planning = next(
            route for route in catalog["routes"] if route["intent"] == "planning"
        )
        self.assertEqual(planning["status"], "ready")
        self.assertEqual(planning["modes"], ["investigate"])
        objective = self.cmd(
            "submit",
            "Le filtre reste actif après effacement.",
            "--scope",
            "report.py",
            "--accept",
            "La liste complète réapparaît",
        )
        oid = objective["objective_id"]
        blocked = self.cmd(
            "start",
            oid,
            "--allow-unpriced",
            "--playbook",
            planning["playbook"],
            ok=False,
        )
        self.assertEqual(blocked["error"]["code"], "policy_denied")
        self.assertIn("investigate", blocked["error"]["message"])
        start = (
            "start",
            oid,
            "--allow-unpriced",
            "--key",
            "bug",
            "--playbook",
            "pstack/bug-fix",
            "--playbook-reason",
            "Régression observable sur le filtre",
        )
        run = self.cmd(*start)
        self.assertEqual(run["playbook"], "pstack/bug-fix")
        self.assertEqual(run["playbook_reason"], "Régression observable sur le filtre")
        self.assertEqual(self.cmd(*start)["run_id"], run["run_id"])
        conflict = self.cmd(*start[:-1], "Different reason", ok=False)
        self.assertIn("different start command", str(conflict))
        plan = self.cmd(
            "start",
            oid,
            "--allow-unpriced",
            "--mode",
            "investigate",
            "--playbook",
            planning["playbook"],
        )
        self.assertEqual(plan["playbook"], "pstack/multi-phase-plan")

    def test_rpc_rejects_ambiguous_or_non_utf8_requests(self):
        self.install()
        for data in (
            b'{"version":2,"version":2}',
            b'{"value":NaN}',
            b'{"value":1e9999}',
            "{}".encode("utf-16"),
        ):
            with self.subTest(data=data):
                reply = subprocess.run(
                    [self.cli, "rpc"],
                    cwd=self.repo,
                    input=data,
                    capture_output=True,
                    check=False,
                )
                self.assertEqual(
                    json.loads(reply.stdout)["error"]["code"], "invalid_request"
                )

    def test_preview_a_branch_shipment_without_contacting_the_provider(self):
        self.install({"delivery_ceiling": "pull_request"})
        (self.root / "providers.json").write_text(
            json.dumps(
                {"github": {"repository": "fixture/reports", "branches": ["main"]}}
            )
        )
        run = self.ship(ceiling="pull_request", target=("--target", "main"))
        draft = self.cmd("ship", run, "pull_request", "--preview")
        self.assertTrue(draft["eligible"], draft)
        binding = draft["binding"]
        self.assertEqual(
            binding["expected_target_revision"], self.git("rev-parse", "main")
        )
        self.assertEqual(binding["target"], {"kind": "branch", "id": "main"})
        self.assertEqual(self.cmd("review", run, "--json")["delivery"], [])
        merge = self.cmd("ship", run, "merge", "--preview", ok=False)
        self.assertFalse(merge["eligible"])
        self.assertIn(
            "ceiling_exceeded", [reason["code"] for reason in merge["reasons"]]
        )

    def test_patch_replays_in_an_independent_clone_and_import_is_idempotent(self):
        self.install()
        run = self.ship()
        self.assertTrue(self.cmd("patch", run, "--preview")["eligible"])
        exported = self.directory / "fix.patch"
        shipped = self.cmd("patch", run, "--output", str(exported))
        self.assertEqual(shipped["state"], "succeeded")
        report = self.cmd("review", run, "--json")
        self.assertIn(
            shipped["delivery_id"], [d["delivery_id"] for d in report["delivery"]]
        )
        self.assertEqual(self.cmd("patch", run)["delivery_id"], shipped["delivery_id"])
        self.assertEqual((self.repo / "report.py").read_text(), "print('before')\n")
        clone = self.directory / "consumer"
        self.git("clone", "--quiet", str(self.repo), str(clone))
        self.git("apply", str(exported), repo=clone)
        observed = subprocess.check_output(
            [sys.executable, "report.py"], cwd=clone, text=True
        )
        self.assertEqual(observed, "after\n")
        args = [
            "registry",
            "import-objectives",
            str(DATA / "contracts/objectives-import.jsonl"),
            "--source",
            "archive",
            "--objective",
            "old-1",
            "--apply",
        ]
        self.assertEqual(self.cmd(*args)["added"], 6)
        self.assertEqual(self.cmd(*args)["added"], 0)
        history = self.cmd(
            "registry", "history", "--source", "archive", "--objective", "old-1"
        )
        self.assertEqual(
            [x["record"]["e"] for x in history["events"]][-2:],
            ["friction", "result.recorded"],
        )
        snapshot = self.directory / "registry.zip"
        self.cmd("registry", "export", str(snapshot))
        self.assertTrue(
            self.cmd("registry", "restore", str(snapshot), "--apply", repo=clone)[
                "paused"
            ]
        )
        self.assertEqual(
            self.cmd("run", "get", "--params", json.dumps({"run_id": run}), repo=clone)[
                "state"
            ],
            "completed",
        )
        self.assertFalse(self.cmd("registry", "resume", repo=clone)["paused"])
        self.assertEqual(
            self.cmd("patch", run, repo=clone)["delivery_id"], shipped["delivery_id"]
        )

    def test_authenticated_http_intake_and_revocation(self):
        self.install()
        principal = {
            "id": "engineer",
            "token_sha256": hashlib.sha256(b"disposable-token").hexdigest(),
            "grants": [
                {
                    "workspace_id": "team",
                    "repository_id": "reports",
                    "capabilities": ["*"],
                }
            ],
        }
        config = self.directory / "host.json"
        record = {
            "public_origin": "http://127.0.0.1",
            "principals": [principal],
            "repositories": [
                {
                    "workspace_id": "team",
                    "repository_id": "reports",
                    "repository": str(self.repo),
                    "state_root": str(self.root),
                }
            ],
        }
        config.write_bytes(encode(record))
        service = Service(config)
        server = service.serve("127.0.0.1", 0)
        self.addCleanup(server.server_close)
        url = "http://127.0.0.1:" + str(server.server_port)
        service.origin = url
        thread = threading.Thread(target=service.run, args=(server,), daemon=True)
        thread.start()
        self.addCleanup(server.shutdown)
        clone = self.directory / "client"
        self.git("clone", "-q", str(self.repo), str(clone))
        self.install({"state": "hosted", "service_url": url}, clone, state_root(clone))
        env = dict(os.environ, KIROS_TOKEN="disposable-token")
        rpc_env = dict(os.environ, KIROS_TOKEN="wrong")
        result = self.cmd("contract", "describe", repo=clone, env=rpc_env, ok=False)
        self.assertEqual(result["error"]["code"], "unauthenticated")
        probe = subprocess.run(
            [
                sys.executable,
                str(DATA / "contracts/probe-client.py"),
                "--cli",
                self.cli,
                "--repository",
                "reports",
                "--workspace",
                "team",
                "--source-system",
                "test",
            ],
            env=env,
            cwd=clone,
            text=True,
            capture_output=True,
            timeout=50,
            check=False,
        )
        self.assertEqual(probe.returncode, 0, probe.stderr + probe.stdout)
        run_id = self.ship(repo=clone, env=env)
        published = self.directory / "hosted.patch"
        shipped = self.cmd(
            "patch", run_id, "--output", str(published), repo=clone, env=env
        )
        self.assertEqual(shipped["state"], "succeeded")
        self.git("apply", str(published), repo=clone)
        self.assertEqual((clone / "report.py").read_text(), "print('after')\n")
        record["principals"] = []
        config.write_bytes(encode(record))
        self.assertEqual(
            self.cmd("objective", "list", repo=clone, env=env, ok=False)["error"][
                "code"
            ],
            "unauthenticated",
        )

    def test_sweep_continues_after_one_repository_fails(self):
        from unittest.mock import patch

        self.install()
        record = {
            "public_origin": "http://127.0.0.1",
            "principals": [],
            "repositories": [
                {
                    "workspace_id": "team",
                    "repository_id": "reports",
                    "state_root": str(self.root),
                    "repository": str(self.repo),
                }
            ],
        }
        config = self.directory / "config.json"
        config.write_bytes(encode(record))
        service = Service(config)
        second = dict(
            record["repositories"][0],
            repository_id="second",
            state_root=str(self.directory / "second"),
        )
        service.repositories[("team", "second")] = second
        with (
            patch(
                "kiros.host.Registry",
                side_effect=[ValueError("broken repository"), object()],
            ),
            patch("kiros.operations.pending_deliveries", return_value=[]) as pending,
            self.assertLogs("kiros.host"),
        ):
            service.sweep({("team", "second"): float("inf")})
            pending.assert_called_once()

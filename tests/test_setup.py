import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from kiros import adapters, setup
from kiros.paths import digest, encode


class SetupTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name).resolve()
        self.repo = self.directory / "checkout"
        self.root = self.directory / "state"
        subprocess.run(["git", "init", "-q", str(self.repo)], check=True)

    def test_interruption_blocks_dispatch_and_preserves_a_third_hash(self):
        plan = setup.plan(self.repo, self.root, {"runtimes": ["codex", "claude"]})
        real = setup.atomic_write
        counter = 0

        def fail(path, data, mode=0o600):
            nonlocal counter
            if self.repo in path.parents:
                counter += 1
                if counter == 2:
                    raise OSError("interrupted")
            return real(path, data, mode)

        with (
            patch.object(setup, "atomic_write", side_effect=fail),
            self.assertRaises(OSError),
        ):
            setup.apply(self.repo, self.root, plan["plan"])
        with self.assertRaisesRegex(ValueError, "interrupted"):
            setup.load_inputs(self.repo, self.root)
        setup.apply(self.repo, self.root, plan["plan"])
        skill = self.repo / ".agents/skills/kiros-work/SKILL.md"
        skill.write_text("locally edited")
        self.assertIn(
            ".agents/skills/kiros-work/SKILL.md",
            setup.plan(self.repo, self.root)["conflicts"],
        )
        removed = setup.remove(self.repo, self.root, True)
        self.assertIn(".agents/skills/kiros-work/SKILL.md", removed["retained"])
        self.assertEqual(skill.read_text(), "locally edited")

    def test_detects_ci_and_monorepo_commands_without_running_them(self):
        workflows = self.repo / ".github/workflows"
        workflows.mkdir(parents=True)
        (workflows / "tests.yml").write_text(
            "jobs:\n  reports:\n    steps:\n      - run: npm run test\n        working-directory: web\n      - run: echo surprise > executed\n"
        )
        package = self.repo / "web"
        package.mkdir()
        (package / "package.json").write_text(
            '{"scripts":{"test":"exit 1","lint":"exit 1"}}'
        )
        plan = setup.plan(self.repo, self.root)
        cmds = plan["discovery"]["commands"]
        self.assertEqual(
            [(c["argv"], c["cwd"]) for c in cmds],
            [(["npm", "run", "test"], "web"), (["npm", "run", "lint"], "web")],
        )
        self.assertIn("tests.yml", cmds[0]["source"])
        self.assertFalse((self.repo / "executed").exists())
        self.assertFalse((self.repo / ".kiros").exists())

    def test_make_check_is_discovered_but_requires_an_exercise(self):
        (self.repo / "Makefile").write_text("check:\n\t@touch executed\n")
        plan = setup.plan(self.repo, self.root)
        command = next(
            c for c in plan["discovery"]["commands"] if c["id"] == "make-check"
        )
        self.assertEqual(command["source"], "Makefile#check")
        self.assertEqual(command["argv"], ["make", "check"])
        setup.apply(self.repo, self.root, plan["plan"])
        capabilities = setup.doctor(self.repo, self.root)["capabilities"]
        result = next(c for c in capabilities if c["id"] == "check.make-check")
        self.assertIn(result["status"], {"untested", "missing"})
        self.assertFalse((self.repo / "executed").exists())

    def test_rejects_pack_drift_and_symlinked_install_paths(self):
        (self.repo / ".kiros").symlink_to(self.directory, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, "symlink"):
            setup.plan(self.repo, self.root)
        (self.repo / ".kiros").unlink()
        path = self.repo / ".kiros/packs/local/route.md"
        path.parent.mkdir(parents=True)
        path.write_bytes(b"old")
        lock = {
            "version": 2,
            "packs": [
                {
                    "id": "local",
                    "source": "repo",
                    "revision": "rev1",
                    "files": {"route.md": digest(b"old")},
                    "exports": {"work": {"path": "route.md", "capabilities": []}},
                }
            ],
        }
        (self.repo / ".kiros/packs.lock.json").write_bytes(encode(lock))
        profile = setup.profiles.defaults(self.repo, setup.detect(self.repo))
        profile["playbooks"] = {"feature": "local/work"}
        plan = setup.plan(self.repo, self.root, {"profile": profile})
        path.write_bytes(b"new")
        with self.assertRaisesRegex(ValueError, "Pack content changed"):
            setup.apply(self.repo, self.root, plan["plan"])
        self.assertFalse((self.root / "install.json").exists())

    def test_registration_is_pinned_and_scope_bound(self):
        from types import SimpleNamespace

        plan = setup.plan(self.repo, self.root, {"runtimes": ["command"]})
        setup.apply(self.repo, self.root, plan["plan"])
        scope = {k: plan["binding"][k] for k in ("workspace_id", "repository_id")}
        program = self.directory / "plugin"
        program.write_text(
            "#!"
            + sys.executable
            + "\nimport os\nassert os.path.isfile(os.environ['KIROS_ADAPTER_CONTEXT'])\n"
        )
        program.chmod(0o700)
        data = {
            "version": 2,
            "id": "local-command",
            "role": "runtime",
            "executable_sha256": digest(program.read_bytes()),
            "argv": [str(program)],
            "scope": scope,
            "registry_identity_ref": "local:local-owner",
            "abilities": ["workspace.read"],
            "kinds": ["investigate"],
            "runtime_id": "command",
            "execution_mode": "observed",
        }
        path = self.directory / "registration.json"
        path.write_bytes(encode(data))

        def cmd(verb, **kwargs):
            return adapters.run(
                SimpleNamespace(verb=verb, **kwargs), self.repo, self.root
            )

        req = cmd("plan", registration=path)
        cmd("apply", plan=req["plan"])
        self.assertEqual(cmd("run", id="local-command")["exit_code"], 0)
        program.write_text("#!/bin/sh\nexit 0")
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            cmd("run", id="local-command")
        cmd("remove", id="local-command", apply=True)
        self.assertEqual(cmd("list")["registrations"], [])

    def test_removal_preserves_preexisting_profile_and_restores_adopted_skill(self):
        profile = setup.profiles.defaults(self.repo, setup.detect(self.repo))
        folder = self.repo / ".kiros"
        folder.mkdir()
        original = encode(profile)
        (folder / "profile.json").write_bytes(original)
        skill = self.repo / ".agents/skills/kiros-work/SKILL.md"
        skill.parent.mkdir(parents=True)
        skill.write_bytes(b"my previous skill")
        p = setup.plan(self.repo, self.root, {"runtimes": ["codex"]}, adopt=True)
        setup.apply(self.repo, self.root, p["plan"])
        setup.remove(self.repo, self.root, True)
        self.assertEqual((folder / "profile.json").read_bytes(), original)
        self.assertEqual(skill.read_bytes(), b"my previous skill")

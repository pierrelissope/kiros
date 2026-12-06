import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

from kiros import setup
from kiros.paths import state_root


class SupervisorTest(unittest.TestCase):
    def test_detached_worker_ships_after_creator_exits_and_drains(self):
        import json

        with tempfile.TemporaryDirectory() as name:
            repo = Path(name).resolve() / "repo"
            env = {**os.environ, "KIROS_HOME": str(repo.parent / "home")}
            subprocess.run(["git", "init", "-q", str(repo)], check=True)
            subprocess.run(
                [
                    "git",
                    "-C",
                    str(repo),
                    "-c",
                    "user.name=Test",
                    "-c",
                    "user.email=test@localhost",
                    "commit",
                    "--allow-empty",
                    "-qm",
                    "fixture",
                ],
                check=True,
            )
            from unittest.mock import patch

            with patch.dict(os.environ, env):
                root = state_root(repo)
                p = setup.plan(repo, root, {"runtimes": ["command"]})
                setup.apply(repo, root, p["plan"])
            cli = str(Path(sys.executable).parent / "kiros")

            def command(*args):
                result = subprocess.run(
                    [cli, *args],
                    cwd=repo,
                    env=env,
                    capture_output=True,
                    text=True,
                    timeout=10,
                    check=True,
                )
                return json.loads(result.stdout)

            owner = command(
                "worker",
                "start",
                "--runtime",
                "command",
                "--interval",
                "0.1",
                "--",
                sys.executable,
                "-c",
                "from pathlib import Path; Path('answer.txt').write_text('42')",
            )
            try:
                self.assertEqual(owner["status"], "running")
                self.assertEqual(
                    command("worker", "start", "--runtime", "command")["instance"],
                    owner["instance"],
                )
                obj = command(
                    "submit",
                    "Add the answer",
                    "--scope",
                    "answer.txt",
                    "--accept",
                    "Answer is 42",
                )
                args = (
                    "start",
                    obj["objective_id"],
                    "--allow-unpriced",
                    "--key",
                    "request-42",
                )
                run = command(*args)
                self.assertEqual(command(*args)["run_id"], run["run_id"])
                until = time.monotonic() + 15
                while time.monotonic() < until:
                    latest = command(
                        "run", "get", "--params", json.dumps({"run_id": run["run_id"]})
                    )
                    if latest["state"] == "completed":
                        break
                    time.sleep(0.1)
                self.assertEqual(latest["state"], "completed", latest)
                self.assertEqual(command("patch", run["run_id"])["state"], "succeeded")
            finally:
                command("worker", "stop", "--runtime", "command")
                until = time.monotonic() + 8
                while (
                    command("worker", "status", "--runtime", "command")["status"]
                    != "stopped"
                ):
                    self.assertLess(time.monotonic(), until)
                    time.sleep(0.1)

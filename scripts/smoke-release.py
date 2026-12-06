"""Install a release into a new repo, dispatch work and check the exported patch."""

import argparse
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument("--object-format", choices=("sha1", "sha256"), default="sha1")
    args = parser.parse_args()
    exe = args.binary.resolve()
    with tempfile.TemporaryDirectory(prefix="kiros-release-") as tmp:
        folder = Path(tmp).resolve()
        repo = folder / "reports"
        env = {**os.environ, "KIROS_HOME": str(folder / "state")}
        subprocess.run(
            ["git", "init", "-q", "--object-format=" + args.object_format, str(repo)],
            check=True,
        )
        (repo / "report.py").write_text("print('before')\n")
        (repo / "pyproject.toml").write_text("")
        (repo / "tests").mkdir()
        (repo / "tests/test_report.py").write_text(
            "import subprocess, sys, unittest\n"
            "class OutputTest(unittest.TestCase):\n"
            "    def test_output(self):\n"
            "        self.assertEqual(subprocess.check_output([sys.executable, 'report.py'], text=True), 'after\\n')\n"
        )
        subprocess.run(["git", "-C", str(repo), "add", "."], check=True)
        subprocess.run(
            [
                "git",
                "-C",
                str(repo),
                "-c",
                "user.name=Builder",
                "-c",
                "user.email=builder@localhost",
                "commit",
                "-qm",
                "fixture",
            ],
            check=True,
        )

        def run(*args):
            result = subprocess.run(
                [str(exe), *args],
                cwd=repo,
                env=env,
                capture_output=True,
                text=True,
                timeout=60,
                check=False,
            )
            if result.returncode:
                raise RuntimeError(
                    " ".join(args[:2]) + ": " + result.stderr + result.stdout
                )
            return json.loads(result.stdout)

        choices = folder / "choices.json"
        choices.write_text('{"runtimes":["command"]}')
        plan = run("setup", "plan", "--choices", str(choices))
        run("setup", "apply", "--plan", plan["plan"])
        assert len(run("contract", "describe")["methods"]) == 44
        objective = run(
            "submit",
            "Fix the reported value",
            "--scope",
            "report.py",
            "--accept",
            "Print after",
        )
        run_id = run("start", objective["objective_id"], "--allow-unpriced")["run_id"]
        actual = run(
            "worker",
            "once",
            "--runtime",
            "command",
            "--",
            sys.executable,
            "-c",
            """from pathlib import Path
p=Path("report.py")
p.write_text(p.read_text().replace("before","after"))""",
        )
        if actual["status"] != "completed":
            raise ValueError(actual)
        outcome = run("run", "get", "--params", json.dumps({"run_id": run_id}))[
            "outcome"
        ]
        artifacts = [
            run("artifact", "get", "--params", json.dumps({"artifact_id": aid}))
            for aid in outcome["artifact_ids"]
        ]
        check = next(a for a in artifacts if a["label"] == "Check python-tests")
        log = folder / "test-output.txt"
        run("artifact", "download", check["artifact_id"], "--output", str(log))
        assert "Ran 1 test" in log.read_text() and "OK" in log.read_text()
        patch = folder / "result.patch"
        receipt = run("patch", run_id, "--output", str(patch))
        clone = folder / "consumer"
        subprocess.run(["git", "clone", "-q", str(repo), str(clone)], check=True)
        subprocess.run(["git", "-C", str(clone), "apply", str(patch)], check=True)
        assert (
            subprocess.check_output(
                [sys.executable, "report.py"], cwd=clone, text=True
            ).strip()
            == "after"
        )
        print(
            json.dumps(
                {
                    "binary": exe.name,
                    "methods": 44,
                    "objective": objective["objective_id"],
                    "run": run_id,
                    "delivery": receipt["delivery_id"],
                    "state": receipt["state"],
                    "consumer_output": "after",
                    "generic_check": "python-tests",
                }
            )
        )


if __name__ == "__main__":
    main()

"""Find reviewable project commands without executing code from the checkout."""

import re
import shlex
import shutil
from pathlib import Path

import yaml

from .paths import contained, git, read_json


def detect(repo):
    commands = {}
    seen = set()
    workflows = sorted(
        p.relative_to(repo).as_posix()
        for p in (repo / ".github/workflows").glob("*.y*ml")
    )

    def add(name, argv, cwd, source):
        if (tuple(argv), cwd) in seen:
            return
        seen.add((tuple(argv), cwd))
        name = re.sub(r"[^a-z0-9._-]+", "-", name.lower())[:52].strip("-.")
        if not name or not name[0].isalpha():
            name = "check-" + name
        identity = name
        number = 1
        while identity in commands:
            number += 1
            identity = f"{name}-{number}"
        commands[identity] = {
            "id": identity,
            "argv": argv,
            "cwd": cwd,
            "source": source,
        }

    for workflow in workflows:
        try:
            content = yaml.safe_load(contained(repo, workflow).read_bytes())
        except yaml.YAMLError:
            continue
        if not isinstance(content, dict) or not isinstance(content.get("jobs"), dict):
            continue
        for job, config in content["jobs"].items():
            if not isinstance(config, dict):
                continue
            defaults = config.get("defaults", content.get("defaults", {}))
            default_cwd = (
                defaults.get("run", {}).get("working-directory", ".")
                if isinstance(defaults, dict)
                else "."
            )
            for step in config.get("steps", []):
                if not isinstance(step, dict) or not isinstance(step.get("run"), str):
                    continue
                cwd = step.get("working-directory", default_cwd)
                if not isinstance(cwd, str) or "$" in cwd:
                    continue
                cwd = Path(cwd).as_posix()
                if cwd != "." and (
                    cwd.startswith("/")
                    or ".." in cwd.split("/")
                    or not contained(repo, cwd).is_dir()
                ):
                    continue
                cmd = step["run"].strip()
                if re.search(r"[;&|<>$`\\\n]", cmd):
                    continue
                try:
                    argv = shlex.split(cmd)
                except ValueError:
                    continue
                if re.match(
                    r"^(?:(?:npm|yarn|pnpm|bun) (?:run )?(?:test|lint|typecheck|build)(?: |$)|(?:go|cargo) test(?: |$)|(?:python3? -m )?(?:pytest|unittest)(?: |$)|make (?:test|check|lint)(?: |$))",
                    cmd,
                ):
                    add(f"ci-{job}-{argv[-1]}", argv, cwd, workflow + "#" + str(job))
    manifests = git(
        repo,
        "ls-files",
        "-co",
        "--exclude-standard",
        "--",
        "package.json",
        "*/package.json",
    ).splitlines()
    for path in sorted(set(manifests)):
        if any(
            part in {"vendor", "node_modules", ".kiros", "dist"}
            for part in Path(path).parts
        ):
            continue
        package = contained(repo, path)
        if not package.is_file():
            continue
        directory = package.parent
        cwd = directory.relative_to(repo).as_posix()
        manager = next(
            (
                name
                for marker, name in (
                    ("pnpm-lock.yaml", "pnpm"),
                    ("bun.lock", "bun"),
                    ("bun.lockb", "bun"),
                    ("yarn.lock", "yarn"),
                )
                if (directory / marker).exists() or (repo / marker).exists()
            ),
            "npm",
        )
        for task in ("test", "lint", "typecheck", "build"):
            if task in read_json(package).get("scripts", {}):
                add(
                    task if cwd == "." else cwd + "-" + task,
                    [manager, "run", task],
                    cwd,
                    path + "#scripts." + task,
                )
    root_names = {path.name for path in repo.iterdir()}
    makefile = next(
        (
            name
            for name in ("GNUmakefile", "makefile", "Makefile")
            if name in root_names and (repo / name).is_file()
        ),
        None,
    )
    if makefile:
        source = contained(repo, makefile).read_text(errors="replace")
        for task in ("test", "check", "lint"):
            if re.search(rf"^{task}[ \t]*:(?!=)", source, re.MULTILINE):
                add(f"make-{task}", ["make", task], ".", f"{makefile}#{task}")
    if (repo / "tests").is_dir() and (repo / "pyproject.toml").is_file():
        argv = (
            ["python3", "-m", "pytest"]
            if "pytest" in (repo / "pyproject.toml").read_text()
            else ["python3", "-m", "unittest", "discover", "-s", "tests"]
        )
        add("python-tests", argv, ".", "pyproject.toml + tests/")
    if (repo / "go.mod").is_file():
        add("go-test", ["go", "test", "./..."], ".", "go.mod")
    if (repo / "Cargo.toml").is_file():
        add("cargo-test", ["cargo", "test"], ".", "Cargo.toml")
    return {
        "commands": list(commands.values()),
        "ci_files": workflows,
        "instructions": [p for p in ("AGENTS.md", "CLAUDE.md") if (repo / p).is_file()],
        "installed_runtimes": [r for r in ("codex", "claude") if shutil.which(r)],
    }

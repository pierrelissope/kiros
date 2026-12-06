"""Offline OS isolation for supervised workspace commands and project checks."""

import os
import platform
import re
import shutil
import subprocess
import tempfile
from pathlib import Path


def wrap(argv, checkout, cwd, procedures=None, *, read_only=False):
    root = Path(checkout).resolve()
    workdir = Path(cwd).resolve()
    workdir.relative_to(root)
    if not (root / ".git").is_dir():
        raise ValueError(
            "Mediation requires a private checkout with its own Git metadata"
        )
    raw = str(workdir / argv[0]) if "/" in argv[0] else shutil.which(argv[0])
    if raw is None:
        raise ValueError("Worker executable is unavailable: " + argv[0])
    executable = str(Path(raw).resolve())
    env = {
        "PATH": "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin",
        "LANG": "C",
        "HOME": "/nonexistent",
        "PYTHONDONTWRITEBYTECODE": "1",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": "/dev/null",
    }
    if platform.system() == "Darwin":
        # Xcode shim launchers query a host-wide service. Use their installed implementation.
        if Path(executable).parent == Path("/usr/bin"):
            developer_tool = (
                Path("/Library/Developer/CommandLineTools/usr/bin")
                / Path(executable).name
            )
            if developer_tool.exists():
                executable = str(developer_tool.resolve())
        launcher = shutil.which("sandbox-exec", path="/usr/bin")
        if not launcher:
            raise ValueError("macOS sandbox-exec is unavailable on this worker")
        # No network, process inspection, host services or arbitrary host reads.
        # Literal ancestor metadata enables realpath()/getcwd() without directory enumeration.
        ancestors = " ".join(
            '(literal "' + str(p).replace("\\", "\\\\").replace('"', '\\"') + '")'
            for p in root.parents
        )
        read_pack = '(allow file-read* (subpath (param "PACK")))' if procedures else ""
        framework_versions = Path("/Library/Frameworks/Python.framework/Versions")
        framework = next(
            (
                parent
                for parent in Path(executable).parents
                if parent.parent == framework_versions
                and re.fullmatch(r"[0-9]+\.[0-9]+", parent.name)
                and Path(executable).parent == parent / "bin"
                and re.fullmatch(r"python[0-9.]*", Path(executable).name)
            ),
            None,
        )
        python_read = (
            "(allow file-read-metadata file-test-existence "
            '(literal "/Library/Frameworks") '
            '(literal "/Library/Frameworks/Python.framework") '
            '(literal "/Library/Frameworks/Python.framework/Versions"))\n'
            '(allow file-read* file-map-executable (subpath (param "PYTHON")))'
            if framework
            else ""
        )
        workspace_write = (
            '(allow file-write* (subpath (param "ROOT")))' if not read_only else ""
        )
        profile = f"""(version 1)
(deny default)
(import "dyld-support.sb")
(allow file-read-metadata file-test-existence (literal "/Library") (literal "/Library/Developer") (literal "/opt") (literal "/opt/homebrew") (literal "/usr"))
{read_pack}
{python_read}
(allow process-exec process-fork sysctl-read)
(allow signal (target self))
(allow file-read-metadata {ancestors})
(allow file-read* file-map-executable (subpath (param "ROOT"))
  (subpath "/usr/bin") (subpath "/usr/lib") (subpath "/usr/libexec") (subpath "/usr/share") (subpath "/bin") (subpath "/sbin") (subpath "/System/Library")
  (subpath "/Library/Developer/CommandLineTools") (subpath "/opt/homebrew/Cellar")
  (subpath "/opt/homebrew/opt") (subpath "/opt/homebrew/bin")
  (subpath "/private/var/db/dyld") (subpath "/dev/fd")
  (literal "/dev/null") (literal "/dev/random") (literal "/dev/urandom"))
{workspace_write}
(allow file-write* (literal "/dev/null"))
(deny file-write* (subpath (param "GIT")) (literal (param "ROOT")))
"""
        return [
            launcher,
            "-D",
            "ROOT=" + str(root),
            "-D",
            "GIT=" + str(root / ".git"),
            *(["-D", "PACK=" + str(procedures)] if procedures else []),
            *(["-D", "PYTHON=" + str(framework)] if framework else []),
            "-p",
            profile,
            executable,
            *argv[1:],
        ], env
    if platform.system() == "Linux":
        launcher = shutil.which("bwrap", path="/usr/bin:/bin")
        if not launcher:
            raise ValueError(
                "Linux mediation requires bubblewrap with namespace support"
            )
        cmd = [
            launcher,
            "--die-with-parent",
            "--new-session",
            "--unshare-all",
            "--clearenv",
            "--proc",
            "/proc",
            "--dev",
            "/dev",
            "--tmpfs",
            "/tmp",
        ]
        for directory in ("/usr", "/lib", "/lib64", "/bin", "/sbin"):
            path = Path(directory)
            if path.is_symlink():
                cmd.extend(["--symlink", os.readlink(path), directory])
            elif path.exists():
                cmd.extend(["--ro-bind", directory, directory])
        cmd.extend(
            [
                "--ro-bind" if read_only else "--bind",
                str(root),
                str(root),
                "--ro-bind",
                str(root / ".git"),
                str(root / ".git"),
                "--chdir",
                str(workdir),
            ]
        )
        if procedures:
            cmd.extend(["--ro-bind", str(procedures), str(procedures)])
        for k, v in env.items():
            cmd.extend(["--setenv", k, v])
        if executable.startswith((str(root) + "/", "/usr/", "/bin/")):
            return [*cmd, "--", executable, *argv[1:]], env
        raise ValueError(
            "Select an executable in the isolated system toolchain or checkout"
        )
    raise ValueError("This host has no supported mediated runner")


def ensure_supported():
    """Exercise namespace creation, the chosen dynamic loader and the writable path before admission."""
    with tempfile.TemporaryDirectory(prefix="kiros-sandbox-check-") as temp:
        probe = Path(temp)
        (probe / ".git").mkdir()
        command, env = wrap(["/bin/sh", "-c", "echo ready > ready"], probe, probe)
        process = subprocess.run(
            command, check=False, env=env, cwd=probe, capture_output=True, timeout=10
        )
        if process.returncode or not (probe / "ready").is_file():
            detail = process.stderr.decode(errors="replace").strip()[:300]
            raise ValueError(
                f"Kernel mediation unavailable (exit {process.returncode}): {detail}"
            )

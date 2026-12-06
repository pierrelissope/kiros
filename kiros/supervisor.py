"""A detached local worker which owns a process lock for its whole lifetime."""

import fcntl
import json
import os
import subprocess
import sys
import time
import uuid

from .paths import atomic_write, digest, encode, read_json


def files(root, runtime):
    return root / "supervisors" / digest(runtime.encode())[7:]


def status(directory):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (directory / "process.lock").open("a+b") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            info = (
                read_json(directory / "process.json")
                if (directory / "process.json").is_file()
                else {}
            )
            return {
                "status": "running",
                **info,
                "draining": (directory / "drain").exists(),
            }
    return {"status": "stopped"}


def manage(repo, root, args):
    directory = files(root, args.runtime)
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (directory / "control.lock").open("a+b") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        current = status(directory)
        if args.verb == "status":
            return current
        if args.verb == "stop":
            if current["status"] == "running":
                atomic_write(directory / "drain", b"stop after current work\n")
                current["draining"] = True
            return current
        if current["status"] == "running":
            return current
        (directory / "drain").unlink(missing_ok=True)
        executable = (
            [sys.executable]
            if getattr(sys, "frozen", False)
            else [sys.executable, "-m", "kiros"]
        )
        argv = executable + [
            "worker",
            "loop",
            "--runtime",
            args.runtime,
            "--interval",
            str(args.interval),
        ]
        if args.mediated:
            argv.append("--mediated")
        for kind in args.kind or []:
            argv.extend(["--kind", kind])
        if args.argv:
            argv.extend(args.argv if args.argv[0] == "--" else ["--", *args.argv])
        nonce = uuid.uuid4().hex
        with (directory / "worker.log").open("ab") as log:
            os.chmod(log.name, 0o600)
            child = subprocess.Popen(
                argv,
                cwd=repo,
                stdin=subprocess.DEVNULL,
                stdout=log,
                stderr=log,
                env={
                    **os.environ,
                    "KIROS_SUPERVISOR": nonce,
                    **(
                        {"PYINSTALLER_RESET_ENVIRONMENT": "1"}
                        if getattr(sys, "frozen", False)
                        else {}
                    ),
                },
                start_new_session=True,
            )
        for _ in range(100):
            current = status(directory)
            if current.get("instance") == nonce:
                return current
            if child.poll() is not None:
                break
            time.sleep(0.05)
        raise ValueError(
            f"Supervisor did not start. Inspect {directory / 'worker.log'}"
        )


def loop(client, repo, root, args, argv):
    from . import operations
    from .core import RPCError
    from .worker import run_once

    directory = files(root, args.runtime)
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (directory / "process.lock").open("a+b") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError("A supervisor already runs this runtime for this checkout")
        atomic_write(
            directory / "process.json",
            encode(
                {
                    "instance": os.environ.get("KIROS_SUPERVISOR", uuid.uuid4().hex),
                    "pid": os.getpid(),
                    "runtime": args.runtime,
                    "mode": "mediated" if args.mediated else "observed",
                }
            ),
        )
        while not (directory / "drain").exists():
            try:
                result = run_once(
                    client,
                    repo,
                    args.runtime,
                    argv or None,
                    kinds=args.kind,
                    mediated=args.mediated,
                )
                if result.get("worked"):
                    print(json.dumps(result), flush=True)
                if client.registry:
                    for did in operations.pending_deliveries(client.registry):
                        print(
                            json.dumps(operations.dispatch(client.registry, did)),
                            flush=True,
                        )
                if result.get("worked"):
                    continue
            except RPCError as exc:
                if exc.code not in {"unavailable", "rate_limited"}:
                    raise
                print(str(exc), file=sys.stderr, flush=True)
            except OSError as exc:
                print(str(exc), file=sys.stderr, flush=True)
            time.sleep(max(0.1, args.interval))
    return {"status": "stopped"}

"""Plan and pin operator-owned adapter executables separately from repository code."""

import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from . import setup
from .paths import atomic_write, digest, encode, read_json

ID = re.compile(r"[a-z][a-z0-9._-]{0,62}\Z")
COMMON = {
    "version",
    "id",
    "role",
    "argv",
    "executable_sha256",
    "scope",
    "registry_identity_ref",
    "abilities",
    "kinds",
}
EXTRA = {
    "runtime": {"runtime_id", "execution_mode", "provider_identity_ref"},
    "verifier": {"checks", "producer"},
    "delivery": {
        "provider",
        "actions",
        "targets",
        "provider_identity_ref",
        "host_capabilities",
    },
}


def strings(values, display):
    if (
        not isinstance(values, list)
        or not values
        or any(not isinstance(s, str) or not s for s in values)
        or len(set(values)) != len(values)
    ):
        raise ValueError(f"{display} must contain distinct nonempty names")
    return set(values)


def verify(reg, binding):
    role = reg.get("role")
    if (
        role not in EXTRA
        or not COMMON <= reg.keys()
        or reg.keys() - (COMMON | EXTRA[role])
    ):
        raise ValueError("Invalid registration fields or role")
    if reg["version"] != 2 or not ID.fullmatch(reg["id"]):
        raise ValueError("Invalid registration ID or version")
    if reg["scope"] != {k: binding[k] for k in ("workspace_id", "repository_id")}:
        raise ValueError("Registration belongs to a different repository")
    if (
        not isinstance(reg["registry_identity_ref"], str)
        or not reg["registry_identity_ref"]
    ):
        raise ValueError("Missing authenticated registry identity reference")
    values = reg["argv"]
    if (
        not isinstance(values, list)
        or not values
        or any(not isinstance(s, str) or not s for s in values)
    ):
        raise ValueError("argv must be a nonempty string array")
    program = Path(values[0])
    if (
        not program.is_absolute()
        or not program.is_file()
        or not os.access(program, os.X_OK)
    ):
        raise ValueError("Adapter needs an executable absolute path")
    if digest(program.read_bytes()) != reg["executable_sha256"]:
        raise ValueError("Adapter executable digest mismatch")
    kinds = strings(reg["kinds"], "kinds")
    if reg["abilities"]:
        strings(reg["abilities"], "abilities")
    elif reg["abilities"] != []:
        raise ValueError("abilities must be an array")
    if role == "runtime":
        if (
            reg.get("execution_mode") not in {"observed", "mediated"}
            or not kinds <= {"investigate", "implement", "review"}
            or not ID.fullmatch(reg.get("runtime_id", ""))
        ):
            raise ValueError("Invalid runtime identity, execution mode or work kinds")
    elif role == "verifier":
        if kinds != {"verify"} or reg.get("producer") not in {
            "assigned",
            "independent",
            "protected_ci",
        }:
            raise ValueError("Invalid verifier kind or producer")
        strings(reg.get("checks"), "checks")
    else:
        if (
            kinds != {"deliver"}
            or not reg.get("provider")
            or not reg.get("provider_identity_ref")
        ):
            raise ValueError("A delivery provider needs an enrolled provider identity")
        if not strings(reg.get("actions"), "actions") <= {
            "patch",
            "pull_request",
            "merge",
            "deploy",
            "rollback",
        }:
            raise ValueError("Unknown delivery action")
        if not {"reserve", "compare", "correlate", "lookup"} <= strings(
            reg.get("host_capabilities"), "host_capabilities"
        ):
            raise ValueError(
                "Provider does not implement all four guarded delivery operations"
            )
        targets = reg.get("targets")
        if (
            not isinstance(targets, list)
            or not targets
            or any(
                set(t) != {"kind", "id"}
                or t["kind"] not in {"checkout", "branch", "environment"}
                or not t["id"]
                for t in targets
            )
        ):
            raise ValueError("A provider needs an explicit destination")


def configure(commands):
    parsers = commands.add_parser(
        "adapter", help="enroll pinned external executables"
    ).add_subparsers(dest="verb", required=True)
    for name in ("plan", "apply", "remove", "run", "list"):
        p = parsers.add_parser(name)
        p.add_argument("--json", action="store_true")
        if name == "plan":
            p.add_argument("--registration", type=Path, required=True)
        if name == "apply":
            p.add_argument("--plan", required=True)
        if name in {"remove", "run"}:
            p.add_argument("--id", required=True)
        if name == "remove":
            p.add_argument("--apply", action="store_true")


def run(args, repo, root):
    binding = setup.installed(root)["binding"]
    directory = root / "adapters"
    if args.verb == "list":
        return {
            "registrations": [read_json(p) for p in sorted(directory.glob("*.json"))]
        }
    if args.verb in {"plan", "apply"}:
        with setup.installation_lock(root, True):
            if args.verb == "plan":
                reg = read_json(args.registration)
                verify(reg, binding)
                old = setup.read_if(directory / (reg["id"] + ".json"))
                plan = {
                    "registration": reg,
                    "previous": digest(old) if old else None,
                    "binding": binding,
                }
                content = encode(plan)
                ident = digest(content)[7:]
                atomic_write(root / "adapter-plans" / (ident + ".json"), content)
                return {"plan": ident, **plan}
            if not re.fullmatch("[0-9a-f]{64}", args.plan):
                raise ValueError("Invalid registration plan digest")
            path = root / "adapter-plans" / (args.plan + ".json")
            if digest(path.read_bytes())[7:] != args.plan:
                raise ValueError("Registration plan digest mismatch")
            plan = read_json(path)
            reg = plan["registration"]
            verify(reg, binding)
            dest = directory / (reg["id"] + ".json")
            expected = encode(reg)
            previous = setup.read_if(dest)
            if previous != expected:
                if (digest(previous) if previous else None) != plan["previous"]:
                    raise ValueError("Concurrent adapter update. Generate a new plan")
                atomic_write(dest, expected)
            return {
                "id": reg["id"],
                "scope": reg["scope"],
                "revision": digest(expected),
                "role": reg["role"],
                "identity": reg["registry_identity_ref"],
                "status": "installed",
            }
    if not ID.fullmatch(args.id):
        raise ValueError("Invalid registration ID")
    path = directory / (args.id + ".json")
    if args.verb == "remove":
        with setup.installation_lock(root, True):
            if path.exists() and args.apply:
                path.unlink()
        return {"applied": args.apply, "id": args.id}
    reg = read_json(path)
    verify(reg, binding)
    if reg["role"] == "delivery":
        raise ValueError("Delivery adapters are invoked by the registry dispatch gate")
    if (
        binding["state"] == "local"
        and reg["registry_identity_ref"] != "local:local-owner"
    ):
        raise ValueError(
            "Use an enrolled service identity for a separate local adapter principal"
        )
    if binding["state"] == "local" and reg.get("producer") in {
        "independent",
        "protected_ci",
    }:
        raise ValueError("This observed local identity cannot attest independently")
    with tempfile.TemporaryDirectory(prefix="kiros-adapter-") as directory_name:
        context = Path(directory_name) / "context.json"
        hosted = binding["state"] == "hosted"
        atomic_write(
            context,
            encode(
                {
                    "version": 2,
                    "adapter_id": args.id,
                    "scope": reg["scope"],
                    "transport": "https-rpc" if hosted else "local-cli",
                    "endpoint": binding["service_url"] + "/v2/rpc"
                    if hosted
                    else shutil.which("kiros"),
                    "registry_identity_ref": reg["registry_identity_ref"],
                    "repository_locator": str(repo),
                }
            ),
            0o400,
        )
        proc = subprocess.run(
            reg["argv"],
            cwd=repo,
            env={**os.environ, "KIROS_ADAPTER_CONTEXT": str(context)},
            stdout=None,
            check=False,
        )
        return {
            "id": args.id,
            "exit_code": proc.returncode,
            "status": "completed" if proc.returncode == 0 else "failed",
        }

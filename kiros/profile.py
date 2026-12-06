"""Resolve repository capabilities and validate the inputs admitted by setup."""

import re
from functools import lru_cache
from pathlib import Path

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

from .paths import DATA, contained, read_json


@lru_cache(maxsize=3)
def schema(name):
    profile = read_json(DATA / "contracts/profile.schema.json")
    registry = Registry().with_resource(profile["$id"], Resource.from_contents(profile))
    return Draft202012Validator(
        read_json(DATA / f"contracts/{name}.schema.json"), registry=registry
    )


def validate(repo, profile, policy, lock):
    from .check_observations import validate_oracle

    for name, value in (("profile", profile), ("policy", policy), ("pack-lock", lock)):
        error = next(schema(name).iter_errors(value), None)
        if error:
            raise ValueError(f"{name} {error.json_path}: {error.message}")
    if profile["default_runtime"] not in profile["runtimes"]:
        raise ValueError("Default runtime must be registered")
    if profile["delivery_ceiling"] not in profile["allowed_actions"]:
        raise ValueError("Delivery ceiling must have an action grant")
    for capability in profile["capabilities"].values():
        if capability["cwd"] != ".":
            contained(repo, capability["cwd"])
    for check in profile["checks"].values():
        if "oracle" in check:
            validate_oracle(repo, check["oracle"])
        if overlay := check.get("regression_overlay"):
            if check["required_producer"] != "assigned" or "oracle" in check:
                raise ValueError(
                    "A regression overlay requires an assigned check without a protected oracle"
                )
            if not overlay["failure_marker"].strip():
                raise ValueError(
                    "The regression overlay needs an observable failure marker"
                )
            for path in overlay["test_paths"]:
                if any(
                    part.casefold() in {".git", ".kiros"} for part in path.split("/")
                ):
                    raise ValueError("Invalid regression overlay path: " + path)
                contained(repo, path)
        if check["driver"] not in profile["capabilities"]:
            raise ValueError("Check references an unknown driver: " + check["driver"])
    for source in (profile, policy):
        for rule in source["rules"].values():
            if set(rule["checks"]).difference(profile["checks"]):
                raise ValueError("Rule references an unregistered check")
            if rule["approvals"] and not rule["roles"]:
                raise ValueError("Approvals require at least one role")
            for pattern in rule["paths"]:
                if any(c in pattern for c in "\\![]") or any(
                    part in {"", ".", ".."} or ("**" in part and part != "**")
                    for part in pattern.split("/")
                ):
                    raise ValueError(f"Unsupported path pattern: {pattern}")
    ids = [p["id"] for p in lock["packs"]]
    if ids != sorted(set(ids)):
        raise ValueError("Pack IDs must be unique and sorted")
    exports = set()
    for pack in lock["packs"]:
        for name, exp in pack["exports"].items():
            if exp["path"] not in pack["files"]:
                raise ValueError(f"Unpinned procedure: {exp['path']}")
            exports.add(pack["id"] + "/" + name)
    for route in profile["playbooks"].values():
        if route not in exports:
            raise ValueError("Playbook is missing from the lock: " + route)


def defaults(repo, discovery):
    profile = read_json(DATA / "contracts/profile.example.json")
    project = re.sub(r"[^a-z0-9._-]+", "-", repo.name.lower())
    profile.update(
        project=(project if re.match("[a-z]", project) else "repo-" + project)[:63],
        runtimes=discovery["installed_runtimes"] or ["command"],
        delivery_ceiling="patch",
        allowed_actions=["patch"],
        rules={},
        checks={},
        capabilities={},
    )
    profile["default_runtime"] = profile["runtimes"][0]
    profile["limits"]["cost_limit_microusd"] = None
    for cmd in discovery["commands"]:
        key = cmd["id"]
        profile["capabilities"][key] = {
            "argv": cmd["argv"],
            "cwd": cmd["cwd"],
            "timeout_seconds": 300,
            "environment": "isolated",
        }
        profile["checks"][key] = {
            "driver": key,
            "required_producer": "assigned",
            "timeout_seconds": 300,
            "can_waive": False,
        }
    return profile


def local_policy(profile):
    return {
        key: profile[key]
        for key in ("version", "allowed_actions", "runtimes", "limits")
    } | {
        "rules": {},
        "approval_max_age_seconds": None,
        "evidence_max_age_seconds": None,
    }


def pack_source(repo, pack_id):
    if pack_id == "kiros-routes":
        return Path(__file__).parent / "routes"
    external = contained(repo, ".kiros/packs/" + pack_id)
    if external.is_dir():
        return external
    directory = "examples/bindings" if pack_id == "kiros-bindings" else "vendor"
    return contained(DATA, f"{directory}/{pack_id}")


def release_lock():
    """Add the reference runtime bindings to the unchanged public protocol fixture."""
    from .paths import digest, encode

    lock = read_json(DATA / "contracts/pack-lock.example.json")
    root = Path(__file__).parent / "routes"
    files = {
        path.relative_to(root).as_posix(): digest(path.read_bytes())
        for path in sorted(root.glob("bindings/pstack/*.json"))
    }
    revision = digest("".join(f"{p}\t{d[7:]}\n" for p, d in files.items()).encode())
    lock["packs"].append(
        {
            "id": "kiros-routes",
            "source": "embedded:kiros-routes",
            "revision": revision,
            "files": files,
            "exports": {
                Path(name).stem: {"path": name, "capabilities": []} for name in files
            },
        }
    )
    lock["packs"].sort(key=lambda pack: pack["id"])
    return encode(lock)

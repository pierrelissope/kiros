"""Plan, apply and repair repository installation using a private journal."""

import base64
import difflib
import fcntl
import json
import os
import re
import shutil
from contextlib import contextmanager
from urllib.parse import urlsplit

from . import profile as profiles
from .discovery import detect
from .paths import DATA, atomic_write, contained, digest, encode, git, read_json

CHOICES = {
    "state",
    "runtimes",
    "default_runtime",
    "delivery_ceiling",
    "improvement_scope",
    "service_url",
    "workspace_id",
    "repository_id",
    "profile",
}
FILES = {"profile": ".kiros/profile.json", "lock": ".kiros/packs.lock.json"}
ACTIONS = ["patch", "pull_request", "merge", "deploy"]


def read_if(path):
    return path.read_bytes() if path.is_file() else None


@contextmanager
def installation_lock(root, exclusive):
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (root / "setup.lock").open("a+b") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH)
        yield


def installed(root):
    path = root / "install.json"
    if not path.is_file():
        raise ValueError(
            "Kiros is not connected here. Run 'kiros setup' in this checkout."
        )
    return read_json(path)


def pack_root(repository, registry_root, pack_id, lock_digest=None):
    if not lock_digest:
        lock_digest = installed(registry_root)["pins"]["lock"]
    if not re.fullmatch("sha256:[0-9a-f]{64}", lock_digest):
        raise ValueError("Invalid lock digest")
    return contained(registry_root / "packs" / lock_digest[7:], pack_id)


def load_inputs(repository, registry_root):
    with installation_lock(registry_root, False):
        if (registry_root / "pending.json").exists():
            raise ValueError(
                "Installation interrupted. Replay the pending setup plan before dispatch"
            )
        pins = installed(registry_root)["pins"]
        result = {
            k: (registry_root / "inputs" / v[7:]).read_bytes() for k, v in pins.items()
        }
        if any(digest(data) != pins[k] for k, data in result.items()):
            raise ValueError("Installed input failed its digest check")
        return result


def pack_files(repo, lock):
    for pack in lock["packs"]:
        source = profiles.pack_source(repo, pack["id"])
        for name, expected in pack["files"].items():
            content = contained(source, name).read_bytes()
            if digest(content) != expected:
                raise ValueError(f"Pack content changed: {pack['id']}/{name}")
            yield pack["id"], name, content


def endpoint(url):
    parts = urlsplit(url)
    loopback = parts.hostname in {"localhost", "127.0.0.1", "::1"}
    if (
        not parts.hostname
        or parts.username
        or parts.password
        or parts.query
        or parts.fragment
        or parts.path not in ("", "/")
        or parts.scheme not in ({"http", "https"} if loopback else {"https"})
    ):
        raise ValueError("Use an HTTPS service origin, or HTTP on loopback")
    return url.rstrip("/")


def plan(repo, root, choices=None, adopt=False):
    choices = choices or {}
    if set(choices) - CHOICES:
        raise ValueError(
            "Unknown setup choices: " + ", ".join(sorted(set(choices) - CHOICES))
        )
    with installation_lock(root, True):
        previous = (
            read_json(root / "install.json") if (root / "install.json").exists() else {}
        )
        discovery = detect(repo)
        profile_path = contained(repo, FILES["profile"])
        profile = choices.get("profile") or (
            read_json(profile_path)
            if profile_path.exists()
            else profiles.defaults(repo, discovery)
        )
        for key in (
            "runtimes",
            "default_runtime",
            "delivery_ceiling",
            "improvement_scope",
        ):
            if key in choices:
                profile[key] = choices[key]
        if (
            "runtimes" in choices
            and "default_runtime" not in choices
            and profile["default_runtime"] not in choices["runtimes"]
        ):
            profile["default_runtime"] = next(iter(choices["runtimes"]), "")
        if "delivery_ceiling" in choices:
            profile["allowed_actions"] = ACTIONS[
                : ACTIONS.index(choices["delivery_ceiling"]) + 1
            ]
        lock_path = contained(repo, FILES["lock"])
        lock_content = (
            lock_path.read_bytes() if lock_path.exists() else profiles.release_lock()
        )
        lock = json.loads(lock_content)
        policy = (
            read_json(root / "policy.json")
            if (root / "policy.json").exists()
            else profiles.local_policy(profile)
        )
        profiles.validate(repo, profile, policy, lock)
        for _ in pack_files(repo, lock):
            pass
        old_profile = read_if(profile_path)
        profile_content = (
            old_profile
            if old_profile and json.loads(old_profile) == profile
            else encode(profile)
        )
        proposed = {FILES["profile"]: profile_content, FILES["lock"]: lock_content}
        for runtime, path in (("codex", ".agents"), ("claude", ".claude")):
            if runtime in profile["runtimes"]:
                proposed[f"{path}/skills/kiros-work/SKILL.md"] = (
                    DATA / "skills/kiros-work/SKILL.md"
                ).read_bytes()
        binding = dict(previous.get("binding", {}))
        binding.setdefault("workspace_id", "local")
        binding.setdefault("repository_id", "repo-" + digest(os.fsencode(repo))[7:23])
        binding.setdefault("state", "local")
        for key in ("state", "workspace_id", "repository_id", "service_url"):
            if key in choices:
                binding[key] = choices[key]
        if binding["state"] not in {"local", "hosted"}:
            raise ValueError("state must be local or hosted")
        if not all(
            re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}", binding[k])
            for k in ("workspace_id", "repository_id")
        ):
            raise ValueError("Invalid workspace or repository ID")
        if previous and any(
            binding.get(k) != previous["binding"].get(k)
            for k in ("repository_id", "workspace_id", "state", "service_url")
            if k in binding or k in previous["binding"]
        ):
            raise ValueError(
                "Rebinding an active installation requires a separate registry"
            )
        if binding["state"] == "hosted":
            missing = [
                k
                for k in ("service_url", "workspace_id", "repository_id")
                if k not in choices and k not in previous.get("binding", {})
            ]
            if missing:
                return {"required_choices": missing, "changes": []}
            binding["service_url"] = endpoint(binding["service_url"])
        active_paths = sorted(proposed)
        originals = dict(previous.get("originals", {}))
        before_images = {}
        changes, conflicts = [], []
        for name in sorted(proposed.keys() | previous.get("managed", {}).keys()):
            current = read_if(contained(repo, name))
            before_images[name] = (
                base64.b64encode(current).decode() if current is not None else None
            )
            if name not in originals:
                originals[name] = before_images[name]
            if name not in active_paths and originals[name] is not None:
                proposed[name] = base64.b64decode(originals[name])
            old = digest(current) if current is not None else None
            expected = previous.get("managed", {}).get(name)
            content = proposed.get(name)
            new = digest(content) if content is not None else None
            if (old != expected and (old != new or expected is not None)) and not adopt:
                conflicts.append(name)
            changes.append(
                {
                    "path": name,
                    "before": old,
                    "after": new,
                    "installed": expected,
                    "diff": list(
                        difflib.unified_diff(
                            (current or b"").decode(errors="replace").splitlines(),
                            (content or b"").decode(errors="replace").splitlines(),
                            n=2,
                        )
                    )
                    if old != new and current is not None
                    else [],
                }
            )
        record = {
            "repository": str(repo),
            "previous_plan": previous.get("plan"),
            "before_images": before_images,
            "active_paths": active_paths,
            "originals": originals,
            "base": git(repo, "rev-parse", "--verify", "HEAD", required=False),
            "changes": changes,
            "binding": binding,
            "policy": policy,
            "discovery": discovery,
            "files": {p: base64.b64encode(b).decode() for p, b in proposed.items()},
            "conflicts": conflicts,
        }
        plan_id = digest(encode(record))[7:]
        atomic_write(root / "plans" / (plan_id + ".json"), encode(record))
        return {
            "plan": plan_id,
            "changes": changes,
            "conflicts": conflicts,
            "binding": binding,
            "discovery": discovery,
            "base": record["base"] or None,
            "required_choices": [],
        }


def apply(repo, root, plan_id):
    if not re.fullmatch("[0-9a-f]{64}", plan_id):
        raise ValueError(
            "Invalid plan digest. Run 'kiros setup plan' and copy the apply command it prints."
        )
    with installation_lock(root, True):
        content = (root / "plans" / (plan_id + ".json")).read_bytes()
        if digest(content)[7:] != plan_id:
            raise ValueError("Plan integrity check failed")
        plan = json.loads(content)
        if plan["repository"] != str(repo) or plan["base"] != git(
            repo, "rev-parse", "--verify", "HEAD", required=False
        ):
            raise ValueError("Checkout or base changed. Generate a fresh plan")
        if plan["conflicts"]:
            raise ValueError(
                "Review local changes and replan with --adopt: "
                + ", ".join(plan["conflicts"])
            )
        ledger_path = root / "install.json"
        current_plan = read_json(ledger_path)["plan"] if ledger_path.is_file() else None
        if current_plan not in {plan_id, plan.get("previous_plan")}:
            raise ValueError("A newer installation exists. Generate a fresh plan")
        pending = root / "pending.json"
        if pending.exists() and read_json(pending)["plan"] != plan_id:
            raise ValueError(
                "Finish the pending plan first: " + read_json(pending)["plan"]
            )
        files = {name: base64.b64decode(value) for name, value in plan["files"].items()}
        inputs = {k: files[v] for k, v in FILES.items()} | {
            "policy": encode(plan["policy"])
        }
        policy_path = root / "policy.json"
        effective_policy = (
            read_json(policy_path)
            if policy_path.exists()
            else profiles.local_policy(json.loads(inputs["profile"]))
        )
        if effective_policy != plan["policy"]:
            raise ValueError("Protected policy changed. Generate a fresh plan")
        pins = {k: digest(v) for k, v in inputs.items()}
        updates = []
        for change in plan["changes"]:
            path = contained(repo, change["path"])
            current = read_if(path)
            old = digest(current) if current is not None else None
            if old == change["after"]:
                continue
            if old != change["before"]:
                raise ValueError("File changed after planning: " + change["path"])
            updates.append((path, change["path"]))
        # Revalidate every pack before the first managed project write.
        for pack, name, data in pack_files(repo, json.loads(inputs["lock"])):
            target = contained(pack_root(repo, root, pack, pins["lock"]), name)
            if read_if(target) != data:
                atomic_write(target, data)
        for key, data in inputs.items():
            atomic_write(root / "inputs" / pins[key][7:], data)
        atomic_write(pending, encode({"plan": plan_id}))
        for path, name in updates:
            if name in files:
                atomic_write(path, files[name], 0o644)
            else:
                path.unlink()
        ledger = {
            "plan": plan_id,
            "binding": plan["binding"],
            "pins": pins,
            "managed": {p: digest(files[p]) for p in plan["active_paths"]},
            "originals": {p: plan["originals"][p] for p in plan["active_paths"]},
        }
        atomic_write(root / "install.json", encode(ledger))
        pending.unlink()
        return {
            "status": "applied",
            "updated": [n for _, n in updates],
            **ledger["binding"],
        }


def remove(repo, root, execute=False):
    with installation_lock(root, True):
        ledger = installed(root)
        if (root / "pending.json").exists():
            raise ValueError("Resume or abort the pending setup plan first")
        removable, retained, restore = [], [], {}
        for name, expected in ledger["managed"].items():
            data = read_if(contained(repo, name))
            if data is None:
                continue
            originals = ledger.get("originals", {})
            if digest(data) != expected or name not in originals:
                retained.append(name)
            elif originals[name] is None:
                removable.append(name)
            elif base64.b64decode(originals[name]) != data:
                restore[name] = base64.b64decode(originals[name])
            else:
                retained.append(name)
        if execute:
            for name in removable:
                contained(repo, name).unlink()
            for name, content in restore.items():
                atomic_write(contained(repo, name), content, 0o644)
            (root / "install.json").unlink()
        return {
            "applied": execute,
            "paths": removable,
            "retained": retained,
            "restore": list(restore),
        }


def abort(repo, root, plan_id):
    with installation_lock(root, True):
        pending = root / "pending.json"
        if not pending.exists() or read_json(pending)["plan"] != plan_id:
            raise ValueError("This is not the pending installation")
        plan = read_json(root / "plans" / (plan_id + ".json"))
        if str(repo) != plan["repository"]:
            raise ValueError("Plan belongs to a different checkout")
        if (root / "install.json").exists() and installed(root)["plan"] == plan_id:
            pending.unlink()
            return {"status": "applied"}
        retained = []
        for change in plan["changes"]:
            path = contained(repo, change["path"])
            current = read_if(path)
            hashed = digest(current) if current is not None else None
            if hashed == change["before"]:
                continue
            if hashed != change["after"]:
                retained.append(change["path"])
                continue
            previous = plan["before_images"][change["path"]]
            if previous is None:
                path.unlink(missing_ok=True)
            else:
                atomic_write(path, base64.b64decode(previous), 0o644)
        pending.unlink()
        return {"status": "aborted", "retained": retained}


def doctor(repo, root):
    from .playbooks import catalog

    inputs = load_inputs(repo, root)
    profile = json.loads(inputs["profile"])
    records = []

    def add(name, ok, reason, action, owner):
        records.append(
            {
                "id": name,
                "status": "ready" if ok else "missing",
                "reason": reason,
                "next_action": None if ok else action,
                "owner": owner,
            }
        )

    base = git(repo, "rev-parse", "--verify", "HEAD", required=False)
    add(
        "baseline",
        bool(base),
        base or "Unborn repository",
        "Create the first commit",
        "repository",
    )
    for runtime in profile["runtimes"]:
        if runtime == "command":
            records.append(
                {
                    "id": "runtime.command",
                    "status": "untested",
                    "reason": "Executable selected at worker launch",
                    "next_action": "Use worker once --runtime command -- PROGRAM [ARGS]",
                    "owner": "operator",
                }
            )
            continue
        resolved = shutil.which(runtime)
        add(
            "runtime." + runtime,
            bool(resolved),
            resolved or "No executable on PATH",
            "Install the adapter executable or supply a worker command",
            "operator",
        )
    for name, cap in profile["capabilities"].items():
        workdir = repo if cap["cwd"] == "." else contained(repo, cap["cwd"])
        exists = bool(
            shutil.which(
                cap["argv"][0],
                path=os.pathsep.join(
                    str(workdir / part) if not os.path.isabs(part) else part
                    for part in os.get_exec_path()
                ),
            )
        )
        records.append(
            {
                "id": "check." + name,
                "status": "untested" if workdir.is_dir() and exists else "missing",
                "reason": str(cap["argv"]),
                "next_action": (
                    f"Run kiros doctor --exercise check.{name}"
                    if workdir.is_dir() and exists
                    else "Install the project prerequisites"
                ),
                "owner": "repository",
            }
        )
    for pack in json.loads(inputs["lock"])["packs"]:
        directory = pack_root(repo, root, pack["id"], digest(inputs["lock"]))
        valid = all(
            (b := read_if(contained(directory, n))) is not None and digest(b) == h
            for n, h in pack["files"].items()
        )
        add(
            "pack." + pack["id"],
            valid,
            pack["revision"],
            "Reapply the reviewed setup plan",
            "setup",
        )
    policy = json.loads(inputs["policy"])
    for runtime in sorted(set(profile["runtimes"]) & set(policy["runtimes"])):
        for route in catalog(repo, root, runtime, inputs=inputs)["routes"]:
            ready = route["status"] == "ready"
            add(
                f"playbook.{runtime}.{route['intent']}",
                ready,
                route.get("reason", route["playbook"]),
                "Install or repair the reviewed route binding",
                "setup",
            )
    return {"binding": installed(root)["binding"], "capabilities": records}

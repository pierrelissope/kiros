"""User-facing workflows over the public RPC operations."""

import json
import os
import shutil
import subprocess
import tempfile
import uuid
from pathlib import Path

from . import setup
from .paths import atomic_write, contained, digest, encode, git, read_json


def key():
    return uuid.uuid4().hex


def dispatch(registry, delivery_id):
    from . import delivery, providers

    for _ in range(2):
        with registry.transaction() as ctx:
            if (ctx.root / "restore-paused").exists() and ctx.get(
                "delivery", delivery_id
            )["state"] == "requested":
                ctx.fail(
                    "invalid_state",
                    "Restore must reconcile outstanding effects before publishing",
                )
            plan = delivery.prepare_dispatch(ctx, delivery_id)
            if (
                (ctx.root / "restore-paused").exists()
                and not plan["lookup_only"]
                and not plan["terminal"]
            ):
                ctx.fail(
                    "invalid_state",
                    "Resume requires lookup-only provider reconciliation",
                )
        observation = providers.perform(plan)
        with registry.transaction() as ctx:
            result = delivery.complete_dispatch(ctx, delivery_id, observation)
        if not observation.get("resume_safe"):
            break
    return result


def pending_deliveries(registry):
    with registry.transaction() as ctx:
        return [
            r["delivery_id"]
            for r in ctx.records("delivery")
            if r["state"] in {"requested", "executing", "reconciling"}
        ]


def start(
    client,
    root,
    objective_id,
    mode,
    target,
    runtime,
    verify,
    op_key,
    unpriced,
    *,
    playbook=None,
    playbook_reason=None,
    units=None,
):
    if playbook_reason and not playbook:
        raise ValueError("--playbook-reason requires --playbook")
    identity = [objective_id, mode, target, runtime, verify, unpriced, client.scope]
    if playbook is not None:
        identity.extend([playbook, playbook_reason])
    if units is not None:
        identity.append({"units": units})
    fingerprint = digest(encode(identity))
    receipt = root / "intents" / digest(encode(["run.start", op_key]))[7:]
    if op_key and receipt.exists():
        saved = read_json(receipt)
        if saved["input"] != fingerprint:
            raise ValueError("This operation key belongs to a different start command")
        return client("run.start", saved["params"], op_key, saved["version"])
    origin = client("run.get", {"run_id": verify}) if verify else None
    revision = {}
    if origin:
        if origin["objective_id"] != objective_id:
            raise ValueError("The verification run belongs to another objective")
        revision["objective_revision"] = origin["objective_revision"]
    objective = client("objective.get", {"objective_id": objective_id, **revision})
    profile = json.loads(setup.load_inputs(None, root)["profile"])
    ceiling = objective["spec"]["delivery_ceiling"]
    if isinstance(target, str):
        target = {"kind": "branch", "id": target}
    params = {
        "objective_id": objective_id,
        "objective_revision": objective["objective_revision"],
        "mode": mode,
        "delivery_ceiling": ceiling,
        "runtime": runtime or profile["default_runtime"],
        "target": target or {"kind": "checkout", "id": client.scope["repository_id"]},
    }
    if playbook is not None:
        params["playbook"] = playbook
    if playbook_reason is not None:
        params["playbook_reason"] = playbook_reason
    if units is not None:
        params["units"] = units
    if origin:
        params["verify_subject"] = subject(origin)
        params["mode"] = "verify"
    if unpriced:
        params["limits"] = {"cost_limit_microusd": None}
    version = objective["version"]
    if op_key:
        with setup.installation_lock(root, True):
            if receipt.exists():
                saved = read_json(receipt)
                if saved["input"] != fingerprint:
                    raise ValueError(
                        "This operation key belongs to a different start command"
                    )
                params, version = saved["params"], saved["version"]
            else:
                atomic_write(
                    receipt,
                    encode(
                        {"input": fingerprint, "params": params, "version": version}
                    ),
                )
    return client("run.start", params, op_key or key(), version)


def subject(run):
    if not run["candidate"]:
        raise ValueError("This run has no published candidate")
    return {
        k: run[k]
        for k in (
            "objective_id",
            "objective_revision",
            "run_id",
            "base",
            "candidate",
            "pins",
        )
    }


def listing(client, params):
    params = dict(params)
    while True:
        page = client("state.list", params)
        yield from page["items"]
        if not page["next_cursor"]:
            return
        params.update(
            cursor=page["next_cursor"], snapshot_cursor=page["snapshot_cursor"]
        )


def patch(client, run_id, decision_ids, op_key, preview):
    return ship(client, run_id, decision_ids, op_key, preview)


def ship(
    client,
    run_id,
    decision_ids,
    op_key,
    preview,
    *,
    action="patch",
    release_digest=None,
    from_deployment=None,
):
    run = client("run.get", {"run_id": run_id})
    binding = {
        "subject": subject(run),
        "action": action,
        "target": run["target"],
        "evidence_ids": [],
        "policy_digest": run["pins"]["policy_digest"],
    }
    if action in ("deploy", "rollback"):
        if run["target"]["kind"] != "environment" or not release_digest:
            raise ValueError(
                "This action requires an environment-target run and --release-digest"
            )
        if action == "rollback" and not from_deployment:
            raise ValueError("Rollback requires --from-deployment")
        binding.update(
            release_digest=release_digest, from_deployment_id=from_deployment
        )
    elif release_digest or from_deployment:
        raise ValueError("Release arguments apply only to deploy and rollback")
    elif action == "patch":
        binding["target"] = {"kind": "checkout", "id": client.scope["repository_id"]}
    else:
        if run["target"]["kind"] != "branch":
            raise ValueError(
                "Start a branch-target run with --target to ship this action"
            )
        binding["expected_target_revision"] = run["base"]
    params = {"binding": binding, "decision_ids": decision_ids}
    review = client("delivery.evaluate", params)
    if preview or not review["eligible"]:
        return review
    params["binding"] = review["binding"]
    return client("delivery.request", params, op_key or key(), review["run_version"])


def exercise(repo, root, name):
    profile = json.loads(setup.load_inputs(repo, root)["profile"])
    if name.startswith("runtime."):
        runtime = name.removeprefix("runtime.")
        executable = shutil.which(runtime)
        if (
            runtime not in profile["runtimes"]
            or runtime not in {"codex", "claude"}
            or not executable
        ):
            return {
                "id": name,
                "status": "blocked",
                "reason": "No installed built-in runtime executable for this profile",
            }
        with tempfile.TemporaryDirectory(prefix="kiros-runtime-") as directory:
            result = subprocess.run(
                [executable, "--version"],
                cwd=directory,
                env={
                    "HOME": directory,
                    "PATH": os.environ.get("PATH", ""),
                    "XDG_CONFIG_HOME": directory,
                    "CODEX_HOME": directory,
                    "CLAUDE_CONFIG_DIR": directory,
                },
                capture_output=True,
                check=False,
                text=True,
                timeout=20,
            )
        return {
            "id": name,
            "status": "ready" if result.returncode == 0 else "blocked",
            "exit_code": result.returncode,
            "version": result.stdout.strip(),
            "exercised": "executable version handshake",
            "model_session": "untested",
        }
    identifier = name.removeprefix("check.")
    definition = profile["checks"].get(identifier, {})
    check = profile["capabilities"].get(definition.get("driver", identifier))
    if not check:
        raise ValueError("No matching executable capability")
    with tempfile.TemporaryDirectory(prefix="kiros-doctor-") as temp:
        destination = Path(temp) / "checkout"
        git(
            repo,
            "-c",
            "core.hooksPath=/dev/null",
            "clone",
            "--quiet",
            "--no-local",
            "--",
            str(repo),
            str(destination),
        )
        if "black_box" in definition.get("oracle", {}):
            from .worker import checked_sample

            sample = checked_sample(
                destination,
                definition,
                check,
                lambda: None,
                definition["timeout_seconds"],
                mediated=True,
            )
            return {
                "id": name,
                "status": "ready" if sample["process"] == "pass" else "blocked",
                "outcome": sample["process"],
                "stdout": sample["log"],
                "revision": git(destination, "rev-parse", "HEAD"),
            }
        cwd = (
            destination if check["cwd"] == "." else contained(destination, check["cwd"])
        )
        try:
            result = subprocess.run(
                check["argv"],
                check=False,
                cwd=cwd,
                timeout=check["timeout_seconds"],
                capture_output=True,
                text=True,
                errors="replace",
            )
            return {
                "id": name,
                "status": "ready" if result.returncode == 0 else "blocked",
                "exit_code": result.returncode,
                "stdout": result.stdout[-3000:],
                "stderr": result.stderr[-3000:],
                "revision": git(destination, "rev-parse", "HEAD"),
            }
        except (OSError, subprocess.TimeoutExpired) as exc:
            return {"id": name, "status": "blocked", "reason": str(exc)}

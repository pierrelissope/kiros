"""Publish and retrieve exact Git objects for isolated Kiros runs."""

import hashlib
import os
import subprocess
import tempfile
from datetime import timedelta
from pathlib import Path


def environment():
    # The Git control process uses the repository passed by the controller and no host filters.
    env = {k: v for k, v in os.environ.items() if not k.startswith(("GIT_", "KIROS_"))}
    return {
        **env,
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_TERMINAL_PROMPT": "0",
    }


def git(repo, *args, check=True, input_data=None):
    return subprocess.run(
        ["git", "-c", "core.hooksPath=/dev/null", "-C", str(repo), *args],
        capture_output=True,
        input=input_data,
        env=environment(),
        check=check,
        timeout=120,
    )


def oid(repo, ref):
    result = git(
        repo,
        "rev-parse",
        "--verify",
        "--end-of-options",
        ref + "^{commit}",
        check=False,
    )
    return result.stdout.decode().strip() if result.returncode == 0 else None


def subject(run, candidate):
    return {
        key: run[key]
        for key in ("objective_id", "objective_revision", "run_id", "base", "pins")
    } | {"candidate": candidate}


def visible(ctx, material):
    from .artifacts import get_artifact

    subject = material["subject"]
    if material["state"] != "available":
        return {"subject": subject, "state": material["state"]}
    if not ctx.has("artifact.read"):
        return {"subject": subject, "state": "restricted"}
    locator = material["locator"]
    if locator["kind"] == "git_bundle":
        if ctx.find("artifact", locator["artifact_id"]) is None:
            return {"subject": subject, "state": "restricted"}
        if get_artifact(ctx, locator["artifact_id"])["state"] != "ready":
            return {"subject": subject, "state": "unavailable"}
    elif oid(ctx.repository, subject["candidate"]) != subject["candidate"]:
        return {"subject": subject, "state": "unavailable"}
    return material


def accept(ctx, run, candidate, locator):
    repo = ctx.repository
    if locator and locator["kind"] == "git_bundle":
        from .artifacts import read_bytes

        artifact = ctx.get("artifact", locator["artifact_id"])
        if artifact["run_id"] != run["run_id"]:
            ctx.fail("not_found", "Candidate material is outside the run")
        data = read_bytes(ctx, artifact["artifact_id"])
        if "sha256:" + hashlib.sha256(data).hexdigest() != locator[
            "digest"
        ] or artifact["bytes"] != len(data):
            ctx.fail("digest_mismatch", "Candidate bundle digest or length differs")
        with tempfile.TemporaryDirectory() as temp:
            bundle = Path(temp) / "candidate.bundle"
            bundle.write_bytes(data)
            clean = Path(temp) / "objects"
            fmt = git(repo, "rev-parse", "--show-object-format").stdout.decode().strip()
            subprocess.run(
                ["git", "init", "--bare", "--object-format=" + fmt, str(clean)],
                check=True,
                capture_output=True,
            )
            result = git(clean, "bundle", "list-heads", str(bundle), check=False)
            refs = {
                ref: obj
                for obj, ref in (
                    line.split() for line in result.stdout.decode().splitlines()
                )
            }
            if (
                refs.get("refs/kiros/base") != run["base"]
                or refs.get("refs/kiros/candidate") != candidate
            ):
                ctx.fail(
                    "object_mismatch", "Bundle must advertise the two exact Kiros refs"
                )
            fetched = git(
                clean,
                "fetch",
                "--no-tags",
                str(bundle),
                "refs/kiros/base:refs/kiros/base",
                "refs/kiros/candidate:refs/kiros/candidate",
                check=False,
            )
            if (
                fetched.returncode
                or git(clean, "fsck", "--full", "--no-dangling", check=False).returncode
            ):
                ctx.fail("object_mismatch", "Git bundle is incomplete or invalid")
            if git(
                repo,
                "fetch",
                "--no-tags",
                "--no-write-fetch-head",
                str(clean),
                "refs/kiros/candidate",
                check=False,
            ).returncode:
                ctx.fail("material_unavailable", "Could not retain the verified bundle")
    else:
        expected = {
            "kind": "repository_object",
            "binding_id": ctx.key[1],
            "oid": candidate,
        }
        if locator and locator != expected:
            ctx.fail(
                "object_mismatch",
                "Object binding does not identify this repository and commit",
            )
        from . import execution

        previous = execution.state(ctx, run["run_id"])["materials"].get(candidate)
        if previous:
            if visible(ctx, previous)["state"] != "available":
                ctx.fail(
                    "material_unavailable",
                    "The run cannot read this candidate material",
                )
            locator = previous["locator"]
        else:
            published = git(
                repo,
                "for-each-ref",
                "--count=1",
                "--contains",
                candidate,
                "--format=%(refname)",
                "refs/heads/",
                "refs/tags/",
                check=False,
            )
            if candidate != run["base"] and (
                published.returncode or not published.stdout.strip()
            ):
                ctx.fail(
                    "material_unavailable",
                    "Supply a bundle for this run or a commit reachable from a repository branch or tag",
                )
            locator = expected
    if (
        oid(repo, candidate) != candidate
        or git(
            repo, "merge-base", "--is-ancestor", run["base"], candidate, check=False
        ).returncode
    ):
        ctx.fail(
            "object_mismatch",
            "Candidate must be an available commit descending from the baseline",
        )
    git(repo, "update-ref", prefix(ctx, run["run_id"]) + "/" + candidate, candidate)
    return {
        "subject": subject(run, candidate),
        "state": "available",
        "locator": locator,
    }


def prefix(ctx, run_id):
    identity = hashlib.sha256(("/".join(ctx.key) + "/" + run_id).encode()).hexdigest()
    return "refs/kiros/retained/" + identity


def export_baseline(ctx, run, data):
    """Materialize only the admitted base and its reachable history on explicit demand."""
    from . import artifacts

    if "baseline_artifact" in data:
        artifact = artifacts.get_artifact(ctx, data["baseline_artifact"])
        if artifact["state"] != "ready":
            ctx.fail(
                "material_unavailable", "The baseline export is no longer available"
            )
        return artifact
    ref = prefix(ctx, run["run_id"]) + "/base"
    if data.get("released_at") or oid(ctx.repository, ref) != run["base"]:
        ctx.fail("material_unavailable", "The admitted baseline is no longer retained")
    with tempfile.TemporaryDirectory() as temp:
        bundle = Path(temp) / "baseline.bundle"
        result = git(ctx.repository, "bundle", "create", str(bundle), ref, check=False)
        if result.returncode:
            ctx.fail("material_unavailable", "Could not export the retained baseline")
        if bundle.stat().st_size > artifacts.MAX_BYTES:
            ctx.fail(
                "material_unavailable",
                "Baseline exceeds the artifact limit; provision the pinned commit in the worker checkout",
            )
        artifact = artifacts.store(
            ctx,
            run["run_id"],
            bundle.read_bytes(),
            "application/x-git-bundle",
            "Admitted Git baseline",
        )
    data["baseline_artifact"] = artifact["artifact_id"]
    return artifact


def release(ctx, run_id, apply=False):
    from . import execution

    ctx.require("run.control")
    run = ctx.get("run", run_id)
    data = execution.state(ctx, run_id)
    raw = git(
        ctx.repository,
        "for-each-ref",
        "--format=%(refname) %(objectname)",
        prefix(ctx, run_id) + "/",
    ).stdout.decode()
    refs = dict(line.split() for line in raw.splitlines())
    reasons = []
    if run["state"] not in execution.TERMINAL:
        reasons.append("Run is still active")
    if data["leases"]:
        reasons.append("Run has a leased unit")
    retention = execution.inputs(ctx, run_id)["profile"]["artifact_retention_days"]
    terminal_at = data.get("terminal_at")
    if not terminal_at:
        row = ctx.db.execute(
            "SELECT MAX(occurred_at) FROM events WHERE workspace_id=? AND repository_id=? AND kind='run' AND resource_id=?",
            (*ctx.key, run_id),
        ).fetchone()
        terminal_at = (row and row[0]) or run["created_at"]
    if execution.moment(ctx.now) < execution.moment(terminal_at) + timedelta(
        days=retention
    ):
        reasons.append("The admitted material retention window is still open")
    for record in ctx.records("run"):
        if (
            record["state"] not in execution.TERMINAL
            and record.get("verify_subject", {}).get("run_id") == run_id
        ):
            reasons.append("An active verifier still needs this run")
            break
    for delivery in ctx.records("delivery"):
        if (
            delivery["state"] not in {"failed", "cancelled", "succeeded"}
            and delivery["binding"]["subject"]["run_id"] == run_id
        ):
            reasons.append("A pending or reconciling delivery still needs this run")
            break
    result = {
        "run_id": run_id,
        "refs": sorted(refs),
        "eligible": not reasons,
        "reasons": reasons,
        "released": bool(data.get("released_at")),
    }
    if not apply or result["released"]:
        return result
    if reasons:
        ctx.fail("invalid_state", "; ".join(reasons))
    if refs:
        commands = "".join(f"delete {ref} {oid}\n" for ref, oid in refs.items())
        git(ctx.repository, "update-ref", "--stdin", input_data=commands.encode())
    data["released_at"] = ctx.now
    data["materials"] = {
        oid: {"subject": m["subject"], "state": "unavailable"}
        for oid, m in data["materials"].items()
    }
    if run.get("material"):
        run["material"] = {
            "subject": run["material"]["subject"],
            "state": "unavailable",
        }
    execution.store(ctx, run_id, data)
    run["version"] += 1
    ctx.put("run", run_id, run, "run.material_released", run_id)
    return {**result, "released": True}

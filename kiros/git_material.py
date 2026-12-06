"""Publish and retrieve exact Git objects for isolated Kiros runs."""

import hashlib
import os
import subprocess
import tempfile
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


def git(repo, *args, check=True):
    return subprocess.run(
        ["git", "-c", "core.hooksPath=/dev/null", "-C", str(repo), *args],
        capture_output=True,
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
    identity = hashlib.sha256(
        ("/".join(ctx.key) + "/" + run["run_id"]).encode()
    ).hexdigest()
    git(repo, "update-ref", f"refs/kiros/retained/{identity}/{candidate}", candidate)
    return {
        "subject": subject(run, candidate),
        "state": "available",
        "locator": locator,
    }

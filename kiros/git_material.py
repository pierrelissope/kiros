"""Publish and retrieve exact Git objects for isolated Kiros runs."""

import hashlib
import subprocess
import tempfile
from pathlib import Path


def git(repo, *args, check=True):
    return subprocess.run(
        ["git", "-c", "core.hooksPath=/dev/null", "-C", str(repo), *args],
        capture_output=True,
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

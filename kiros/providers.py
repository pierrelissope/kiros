"""Trusted delivery adapters. This module runs outside the registry transaction."""

import datetime
import hashlib
import json
import re
import sqlite3
import subprocess
import tempfile
import urllib.parse
from pathlib import Path

from . import provider_plugins
from .database import pg_connect, postgres_config
from .git_material import git


def config(root):
    path = Path(root) / "providers.json"
    return json.loads(path.read_bytes()) if path.is_file() else {}


def destination_config(root, action, target, scope):
    settings = config(root)
    github = settings.get("github", {})
    choices = provider_plugins.registrations(root, scope, action, target)
    tid = target["id"]
    if action == "patch":
        choices["git-patch"] = {"id": "git-patch"}
    if action in ("deploy", "rollback") and tid in settings.get("environments", []):
        choices["controlled"] = {"id": "controlled", "environment": tid}
    if (
        action in ("merge", "pull_request")
        and github.get("repository")
        and tid in github.get("branches", [])
        and (action != "merge" or tid in github.get("guarded_merge", {}))
    ):
        choices["github"] = {
            "id": "github",
            "repository": github["repository"],
            "writer_login": github.get("writer_login"),
            "branches": [tid],
            "guarded_merge": {tid: github["guarded_merge"][tid]}
            if tid in github.get("guarded_merge", {})
            else {},
        }
    selected = settings.get("routes", {}).get("/".join((action, target["kind"], tid)))
    if selected is not None:
        return choices.get(selected)
    return next(iter(choices.values())) if len(choices) == 1 else None


def _time():
    return (
        datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")
    )


def receipt(plan, provider, remote, ref, **fields):
    d = plan["delivery"]
    return dict(
        provider=provider,
        effect_key=d["delivery_id"],
        provider_receipt=remote,
        result_ref=ref,
        action=d["binding"]["action"],
        observed_at=_time(),
        **fields,
    )


def _ledger(plan):
    postgres = postgres_config(Path(plan["root"]))
    if postgres is not None:
        return pg_connect(postgres)
    db = sqlite3.connect(
        str(Path(plan["root"]) / "provider-effects.sqlite3"), timeout=20
    )
    db.execute("PRAGMA journal_mode=WAL")
    db.execute(
        "CREATE TABLE IF NOT EXISTS release_state(scope TEXT,target TEXT,deployment TEXT,digest TEXT, PRIMARY KEY(scope,target))"
    )
    db.execute(
        "CREATE TABLE IF NOT EXISTS effect_log(scope TEXT,effect TEXT,receipt TEXT, PRIMARY KEY(scope,effect))"
    )
    db.execute(
        "CREATE TABLE IF NOT EXISTS forge_guards(target TEXT PRIMARY KEY, effect TEXT)"
    )
    db.execute(
        "CREATE TABLE IF NOT EXISTS release_artifacts(scope TEXT,digest TEXT,body BLOB,PRIMARY KEY(scope,digest))"
    )
    db.execute(
        "CREATE TABLE IF NOT EXISTS github_draft(scope TEXT,effect TEXT,phase TEXT,PRIMARY KEY(scope,effect))"
    )
    return db


def _lock_ledger(db, *identity):
    if isinstance(db, sqlite3.Connection):
        db.execute("BEGIN IMMEDIATE")
    else:
        db.execute("BEGIN")
        db.lock("provider", *identity)


def read_environment(root, scope, target):
    """The controlled provider serves the immutable bytes currently promoted to target."""
    db = _ledger({"root": root})
    try:
        row = db.execute(
            "SELECT s.deployment,s.digest,a.body FROM release_state s JOIN release_artifacts a ON s.scope=a.scope AND s.digest=a.digest WHERE s.scope=? AND s.target=?",
            (json.dumps(scope, sort_keys=True), target),
        ).fetchone()
        if row is None:
            raise LookupError("No deployed artifact exists in this environment.")
        deployment, digest, body = row
        if "sha256:" + hashlib.sha256(body).hexdigest() != digest:
            raise ValueError(
                "Controlled environment content differs from its release identity."
            )
        return deployment, digest, bytes(body)
    finally:
        db.close()


def _release(plan):
    d = plan["delivery"]
    b = d["binding"]
    scope = json.dumps(plan["scope"], sort_keys=True)
    target = b["target"]["id"]
    did = d["delivery_id"]
    db = _ledger(plan)
    try:
        _lock_ledger(db, "release", scope, target)
        old = db.execute(
            "SELECT receipt FROM effect_log WHERE scope=? AND effect=?", (scope, did)
        ).fetchone()
        if old:
            return {"state": "succeeded", "receipt": json.loads(old[0])}
        if plan["lookup_only"]:
            return {
                "state": "reconciling",
                "reason": "No confirmed provider result yet.",
            }
        current = db.execute(
            "SELECT deployment,digest FROM release_state WHERE scope=? AND target=?",
            (scope, target),
        ).fetchone()
        if (current[0] if current else None) != b["from_deployment_id"]:
            return {
                "state": "failed",
                "reason": "Deployment identity changed before promotion.",
            }
        if b["action"] == "rollback":
            known = any(
                json.loads(row[0]).get("release_digest") == b["release_digest"]
                and json.loads(row[0])
                .get("result_ref", "")
                .startswith("controlled://" + target + "/")
                for row in db.execute(
                    "SELECT receipt FROM effect_log WHERE scope=?", (scope,)
                )
            )
            if not known:
                return {
                    "state": "failed",
                    "reason": "Release was never deployed to this environment.",
                }
        if b["action"] == "deploy":
            body = plan.get("release_bytes")
            if (
                not isinstance(body, bytes)
                or "sha256:" + hashlib.sha256(body).hexdigest() != b["release_digest"]
            ):
                return {
                    "state": "failed",
                    "reason": "Artifact bytes do not match the authorized release.",
                }
            db.execute(
                "INSERT INTO release_artifacts VALUES(?,?,?) ON CONFLICT(scope,digest) DO NOTHING",
                (scope, b["release_digest"], body),
            )
        dep = "release-" + did
        r = receipt(
            plan,
            "controlled",
            dep,
            "controlled://" + target + "/" + dep,
            deployment_id=dep,
            release_digest=b["release_digest"],
        )
        db.execute(
            "INSERT INTO release_state VALUES (?,?,?,?) ON CONFLICT(scope,target) DO UPDATE SET deployment=excluded.deployment,digest=excluded.digest",
            (scope, target, dep, b["release_digest"]),
        )
        db.execute("INSERT INTO effect_log VALUES(?,?,?)", (scope, did, json.dumps(r)))
        db.commit()
        return {"state": "succeeded", "receipt": r}
    finally:
        db.close()


def _gh(method, path, body=None):
    args = ["gh", "api", "--hostname", "github.com", "--method", method, path]
    if body is not None:
        args += ["--input", "-"]
    r = subprocess.run(
        args,
        input=json.dumps(body).encode() if body is not None else None,
        capture_output=True,
        timeout=40,
        check=False,
    )
    if r.returncode:
        raise RuntimeError("GitHub did not confirm the requested operation.")
    return json.loads(r.stdout)


def _phase(db, plan, update=None):
    # The table name predates merge support. Each delivery records its own write boundary.
    key = (json.dumps(plan["scope"], sort_keys=True), plan["delivery"]["delivery_id"])
    row = db.execute(
        "SELECT phase FROM github_draft WHERE scope=? AND effect=?", key
    ).fetchone()
    before = row[0] if row else None
    if update is None:
        return before
    if before != update[0]:
        return False
    db.execute(
        "INSERT INTO github_draft VALUES(?,?,?) ON CONFLICT(scope,effect) DO UPDATE SET phase=excluded.phase",
        (*key, update[1]),
    )
    return True


def draft_phase(plan, update=None):
    db = _ledger(plan)
    try:
        _lock_ledger(
            db,
            "draft",
            json.dumps(plan["scope"], sort_keys=True),
            plan["delivery"]["delivery_id"],
        )
        result = _phase(db, plan, update)
        db.commit()
        return result
    finally:
        db.close()


def merge_phase(plan, update=None):
    """Fence the possibly-issued PUT and its target guard in the same transaction."""
    lock = (
        plan["provider_config"]["repository"].lower()
        + ":"
        + plan["delivery"]["binding"]["target"]["id"]
    )
    did = plan["delivery"]["delivery_id"]
    db = _ledger(plan)
    try:
        _lock_ledger(db, "github", lock)
        guard = db.execute(
            "SELECT effect FROM forge_guards WHERE target=?", (lock,)
        ).fetchone()
        if update == (None, "preflight") and guard and guard[0] == did:
            # A pre-upgrade owner may already have sent its PUT.
            return False
        if update == ("preflight", "putting") and (not guard or guard[0] != did):
            return False
        result = _phase(db, plan, update)
        if result and update and update[1] in ("stopped", "rejected"):
            db.execute(
                "DELETE FROM forge_guards WHERE target=? AND effect=?", (lock, did)
            )
        db.commit()
        return result
    finally:
        db.close()


def _pull(plan):
    d = plan["delivery"]
    b = d["binding"]
    gh = (
        plan["provider_config"]
        if "provider_config" in plan
        else config(plan["root"])["github"]
    )
    plan = dict(plan, provider_config=gh)
    repo = gh["repository"]
    target = b["target"]["id"]
    oid = b["subject"]["candidate"]
    did = d["delivery_id"]
    if not re.fullmatch(r"[\w.-]+/[\w.-]+", repo):
        raise ValueError("Invalid enrolled GitHub repository.")
    path = "repos/" + repo
    branch = "kiros/" + oid
    owner = repo.split("/")[0]

    def lookup():
        qs = urllib.parse.urlencode(
            {
                "head": owner + ":" + branch,
                "base": target,
                "state": "all",
                "per_page": 100,
            }
        )
        rows = _gh("GET", path + "/pulls?" + qs)
        candidates = [
            p
            for p in rows
            if p["head"]["sha"] == oid
            and p["base"]["ref"] == target
            and (p["head"]["repo"] or {}).get("full_name", "").lower() == repo.lower()
            and p["body"]
            and ("<!-- kiros:" + plan["scope_key"] + ":" + oid + " -->") in p["body"]
        ]
        if len(candidates) > 1:
            raise RuntimeError("Multiple provider PRs match the same operation.")
        if rows and not candidates:
            raise RuntimeError(
                "Existing PR identity cannot be attributed to this operation."
            )
        return candidates[0] if candidates else None

    if b["action"] == "merge" and not plan["lookup_only"]:
        merge_phase(plan, (None, "preflight"))
    pr = lookup()
    if b["action"] == "pull_request":
        if not pr and plan["lookup_only"]:
            return {
                "state": "reconciling",
                "reason": "GitHub has not confirmed the draft.",
            }
        if not pr:
            phase = draft_phase(plan)
            if phase is None and draft_phase(plan, (None, "branch")):
                phase = "branch"
            if phase not in ("branch", "branch_ready"):
                return {
                    "state": "reconciling",
                    "reason": "The PR submission may already have reached GitHub. Inspect the correlated PR before any new send.",
                }
            base = _gh(
                "GET", path + "/git/ref/heads/" + urllib.parse.quote(target, safe="")
            )["object"]["sha"]
            if base != b["expected_target_revision"]:
                return {"state": "failed", "reason": "The proposal target moved."}
            # Use an explicit remote URL. Git's non-forced push refuses an unrelated branch update.
            url = "https://github.com/" + repo + ".git"
            ref = "refs/heads/" + branch
            refs = (
                git(plan["repository"], "ls-remote", url, ref).stdout.decode().split()
            )
            if refs and refs[0] != oid:
                return {
                    "state": "failed",
                    "reason": "Proposal branch has an unexpected head.",
                }
            if phase == "branch":
                if not refs:
                    git(
                        plan["repository"],
                        "push",
                        "--force-with-lease=" + ref + ":",
                        url,
                        oid + ":" + ref,
                    )
                draft_phase(plan, ("branch", "branch_ready"))
                return {
                    "state": "reconciling",
                    "reason": "The proposal branch exists. Revalidate authorization before opening the draft.",
                    "resume_safe": True,
                }
            if not refs:
                return {
                    "state": "failed",
                    "reason": "The previously published branch is missing.",
                }
            if not draft_phase(plan, ("branch_ready", "posting")):
                return {
                    "state": "reconciling",
                    "reason": "Another dispatcher owns the PR submission.",
                }
            _gh(
                "POST",
                path + "/pulls",
                {
                    "title": "Kiros change " + oid[:12],
                    "head": branch,
                    "base": target,
                    "draft": True,
                    "body": "<!-- kiros:"
                    + plan["scope_key"]
                    + ":"
                    + oid
                    + " -->\n<!-- delivery:"
                    + did
                    + " -->",
                },
            )
            pr = lookup()
        if not pr:
            return {
                "state": "reconciling",
                "reason": "Waiting for authoritative PR lookup.",
            }
        expected_login = gh.get("writer_login")
        if not expected_login and target in gh.get("guarded_merge", {}):
            expected_login = gh["guarded_merge"][target] + "[bot]"
        if not expected_login:
            expected_login = _gh("GET", "user")["login"]
        if (
            draft_phase(plan) != "posting"
            or f"<!-- delivery:{did} -->" not in pr["body"]
            or (pr.get("user") or {}).get("login", "").lower() != expected_login.lower()
            or pr["head"].get("ref") != branch
        ):
            return {
                "state": "reconciling",
                "reason": "The observed PR lacks the reserved operation, enrolled publisher or immutable proposal branch.",
            }
        return {
            "state": "succeeded",
            "receipt": receipt(
                plan,
                "github",
                str(pr["id"]),
                pr["html_url"],
                pull_request_id=str(pr["number"]),
                observed_revision=oid,
            ),
        }
    if not pr:
        unsent = not plan["lookup_only"] and merge_phase(
            plan, ("preflight", "rejected")
        )
        return {
            "state": "failed" if unsent else "reconciling",
            "reason": "The bound draft PR was not found.",
        }
    number = str(pr["number"])
    purl = path + "/pulls/" + number
    # The target guard persists across restarts and ambiguous sends.
    lock = repo.lower() + ":" + target
    db = _ledger(plan)
    try:
        _lock_ledger(db, "github", lock)
        row = db.execute(
            "SELECT effect FROM forge_guards WHERE target=?", (lock,)
        ).fetchone()
        if row and row[0] != did:
            return {
                "state": "reconciling",
                "reason": "Another target effect is under reconciliation.",
            }
        phase = _phase(db, plan)
        legacy_owner = phase is None and row and row[0] == did
        may_send = not plan["lookup_only"] and phase == "preflight"
        if may_send:
            db.execute(
                "INSERT INTO forge_guards VALUES(?,?) ON CONFLICT(target) DO NOTHING",
                (lock, did),
            )
        db.commit()
        current = _gh("GET", purl)
        if not current.get("merged") and not may_send:
            return {
                "state": "reconciling",
                "reason": "The provider merge is still unconfirmed.",
            }
        if not current.get("merged"):
            rule = _gh(
                "GET",
                path
                + "/branches/"
                + urllib.parse.quote(target, safe="")
                + "/protection",
            )
            restr = rule.get("restrictions") or {}
            app = gh.get("guarded_merge", {}).get(target)
            exclusive = (
                app
                and [a["slug"] for a in restr.get("apps", [])] == [app]
                and not restr.get("users")
                and not restr.get("teams")
                and rule.get("enforce_admins", {}).get("enabled")
                and not rule.get("allow_force_pushes", {}).get("enabled")
                and not rule.get("allow_deletions", {}).get("enabled")
            )
            base = _gh(
                "GET", path + "/git/ref/heads/" + urllib.parse.quote(target, safe="")
            )["object"]["sha"]
            if (
                not exclusive
                or base != b["expected_target_revision"]
                or current["head"]["sha"] != oid
                or current["draft"]
            ):
                if merge_phase(plan, ("preflight", "rejected")):
                    return {
                        "state": "failed",
                        "reason": "Guard, review readiness, PR head or target base is ineligible.",
                    }
                return {
                    "state": "reconciling",
                    "reason": "Another dispatcher crossed the merge boundary.",
                }
            if not merge_phase(plan, ("preflight", "putting")):
                return {
                    "state": "reconciling",
                    "reason": "Another dispatcher owns or stopped this merge.",
                }
            _gh("PUT", purl + "/merge", {"sha": oid, "merge_method": "merge"})
            current = _gh("GET", purl)
        if not current.get("merged") or current["head"]["sha"] != oid:
            return {
                "state": "reconciling",
                "reason": "The requested merge remains unconfirmed.",
            }
        if not legacy_owner and merge_phase(plan) != "putting":
            unsent = merge_phase(plan, ("preflight", "rejected"))
            return {
                "state": "failed" if unsent else "reconciling",
                "reason": "The observed merge cannot be attributed to this submission.",
            }
        merged = current["merge_commit_sha"]
        commit = _gh("GET", path + "/git/commits/" + merged)
        parents = [x["sha"] for x in commit.get("parents", [])]
        actor = (current.get("merged_by") or {}).get("login", "")
        expected_actor = gh["guarded_merge"][target] + "[bot]"
        db.execute("DELETE FROM forge_guards WHERE target=? AND effect=?", (lock, did))
        db.commit()
        if (
            parents != [b["expected_target_revision"], oid]
            or actor.lower() != expected_actor.lower()
        ):
            return {
                "state": "failed",
                "reason": "The observed merge does not match the authorized actor and revisions.",
            }
        return {
            "state": "succeeded",
            "receipt": receipt(
                plan, "github", merged, current["html_url"], observed_revision=merged
            ),
        }
    finally:
        db.close()


def patch_bytes(repository, subject):
    from .artifacts import MAX_BYTES

    args = [
        "git",
        "-c",
        "core.hooksPath=/dev/null",
        "-C",
        str(repository),
        "diff",
        "--binary",
        "--full-index",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        subject["base"],
        subject["candidate"],
        "--",
    ]
    with tempfile.TemporaryFile() as output:
        subprocess.run(
            args, stdout=output, stderr=subprocess.PIPE, timeout=120, check=True
        )
        if output.tell() > MAX_BYTES:
            raise OverflowError("Patch exceeds the artifact transfer limit.")
        output.seek(0)
        return output.read()


def perform(plan):
    if plan.get("terminal"):
        return {"state": plan["delivery"]["state"]}
    b = plan["delivery"]["binding"]
    action = b["action"]
    try:
        if "registration" in plan.get("provider_config", {}):
            return provider_plugins.perform(
                plan["provider_config"]["registration"], plan
            )
        if action == "patch":
            try:
                data = patch_bytes(plan["repository"], b["subject"])
            except (OverflowError, subprocess.SubprocessError, OSError):
                return {
                    "state": "failed",
                    "reason": "The complete Git patch could not be exported within the artifact limit.",
                }
            return {"state": "succeeded", "patch": data}
        if action in ("deploy", "rollback"):
            return _release(plan)
        return _pull(plan)
    except (
        OSError,
        ValueError,
        RuntimeError,
        KeyError,
        subprocess.SubprocessError,
        sqlite3.Error,
    ):
        return {
            "state": "reconciling",
            "reason": "Unable to confirm provider state. Inspect the reserved provider identity before any retry.",
        }

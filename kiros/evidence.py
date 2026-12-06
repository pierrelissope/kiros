"""Bind observations to an authenticated producer and immutable execution inputs."""

import json

from . import artifacts


def definition_digest(profile, check_id):
    check = profile["checks"][check_id]
    content = {"check": check, "driver": profile["capabilities"][check["driver"]]}
    return artifacts.digest(
        json.dumps(
            content, ensure_ascii=False, sort_keys=True, separators=(",", ":")
        ).encode()
    )


def subject_of(run):
    return {
        k: run[k]
        for k in (
            "run_id",
            "objective_id",
            "objective_revision",
            "base",
            "candidate",
            "pins",
        )
    }


def revision(ctx, run):
    obj = ctx.get("objective", run["objective_id"])
    if obj["objective_revision"] == run["objective_revision"]:
        return obj["spec"]
    row = ctx.db.execute(
        "SELECT content FROM objective_revisions WHERE workspace_id=? AND repository_id=? AND objective_id=? AND revision=?",
        (*ctx.key, run["objective_id"], run["objective_revision"]),
    ).fetchone()
    if row is None:
        ctx.fail("not_found", "The pinned objective revision is unavailable.")
    doc = json.loads(row[0])
    return doc.get("spec", doc)


def handle(ctx, method, p):
    from . import execution

    if method == "evidence.get":
        return ctx.get("evidence", p["evidence_id"])
    subject, check = p["subject"], p["check"]
    run = ctx.get("run", subject["run_id"])
    if any(
        run[key] != subject[key]
        for key in ("objective_id", "objective_revision", "base", "pins")
    ):
        ctx.fail("policy_denied", "The observation does not match the pinned run.")
    author = execution.candidate_author(ctx, run["run_id"], subject["candidate"])
    if subject["candidate"] not in (run["candidate"], run["base"]) and author is None:
        ctx.fail("policy_denied", "The candidate was never registered on this run.")
    spec = revision(ctx, run)
    if check["criterion_id"] not in {c["id"] for c in spec["criteria"]}:
        ctx.fail("policy_denied", "Unknown objective criterion.")
    profile = execution.inputs(ctx, run["run_id"])["profile"]
    if (
        check["check_id"] not in profile["checks"]
        or definition_digest(profile, check["check_id"]) != check["definition_digest"]
    ):
        ctx.fail(
            "digest_mismatch",
            "Check definition differs from its pinned project definition.",
        )
    producer = "assigned"
    authorized_check = "check:" + check["check_id"] in ctx.capabilities
    for level in ("protected_ci", "independent"):
        if (
            "producer:" + level in ctx.capabilities
            and authorized_check
            and author != ctx.principal
        ):
            producer = level
            break
    if "regression_overlay" in profile["checks"][check["check_id"]]:
        producer = "assigned"
    work = None
    if "lease" in p:
        work = execution.validate_lease(ctx, p["lease"])
        if work.get("subject") is not None and work["subject"] != subject:
            ctx.fail("policy_denied", "The verifier work is bound to another subject.")
        if work["run_id"] != subject["run_id"] and work.get("subject") != subject:
            ctx.fail("policy_denied", "The work lease belongs to another run.")
        if work["kind"] not in ("implement", "verify", "review", "investigate"):
            ctx.fail("policy_denied", "This work cannot attest a check.")
        if (
            work.get("criterion_ids")
            and check["criterion_id"] not in work["criterion_ids"]
        ):
            ctx.fail("policy_denied", "Criterion exceeds the work assignment.")
        if work["kind"] not in ("verify", "review") or (
            producer != "assigned" and not execution.mediated_lease(ctx, p["lease"])
        ):
            producer = "assigned"
    elif producer == "assigned" and "*" not in ctx.capabilities:
        ctx.fail("policy_denied", "Use a work lease or an enrolled check issuer.")
    for aid in check["artifact_ids"]:
        art = artifacts.get_artifact(ctx, aid)
        if art["state"] != "ready" or art["run_id"] not in {
            run["run_id"],
            work["run_id"] if work else run["run_id"],
        }:
            ctx.fail(
                "policy_denied",
                "Evidence artifact is unavailable or belongs to different work.",
            )
    if "supersedes" in p:
        old = ctx.get("evidence", p["supersedes"])
        if (
            old["issuer"] != ctx.principal
            or old["subject"] != subject
            or any(
                old["check"][k] != check[k]
                for k in ("check_id", "criterion_id", "definition_digest")
            )
        ):
            ctx.fail(
                "policy_denied",
                "Superseded evidence must have the same issuer, subject and check.",
            )
    eid = ctx.id("ev")
    doc = {
        "evidence_id": eid,
        "subject": subject,
        "check": check,
        "issuer": ctx.principal,
        "recorded_at": ctx.now,
    }
    if "supersedes" in p:
        doc["supersedes"] = p["supersedes"]
    ctx.put("evidence-origin", eid, {"version": 1, "producer": producer})
    return ctx.put("evidence", eid, doc, "evidence.recorded", run_id=run["run_id"])

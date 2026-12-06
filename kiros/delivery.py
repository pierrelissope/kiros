"""Reserve, authorize, dispatch and reconcile one observable delivery effect."""

import hashlib
import json

from . import artifacts, decisions, delivery_policy, evidence, providers

TERMINAL = {"succeeded", "failed", "cancelled"}


def _save(ctx, d, state, **fields):
    obj = dict(d, version=d["version"] + 1, state=state, **fields)
    return ctx.put(
        "delivery",
        d["delivery_id"],
        obj,
        "delivery." + state,
        run_id=d["binding"]["subject"]["run_id"],
    )


def _deny(ctx, result):
    codes = {r["code"] for r in result["reasons"]}
    if "stale_subject" in codes or "target_changed" in codes or "stale_policy" in codes:
        code = "stale_subject"
    elif (
        "scope_denied" in codes
        or "ceiling_exceeded" in codes
        or "provider_blocked" in codes
    ):
        code = "policy_denied"
    elif "approval_required" in codes:
        code = "approval_required"
    else:
        code = "checks_pending"
    ctx.fail(code, " ".join(r["message"] for r in result["reasons"]))


def _identity(route, b):
    action, target, subject = b["action"], b["target"], b["subject"]
    if action == "pull_request":
        transition = [subject["candidate"]]
    elif action == "patch":
        transition = [subject["base"], subject["candidate"]]
    elif action == "merge":
        transition = [b["expected_target_revision"], subject["candidate"]]
    else:
        transition = [b["from_deployment_id"], b["release_digest"]]
    provider = [
        route["id"],
        route.get("repository"),
        route.get("registration", {}).get("provider_identity_ref"),
    ]
    return hashlib.sha256(
        json.dumps(
            [provider, action, target, transition],
            sort_keys=True,
            separators=(",", ":"),
        ).encode()
    ).hexdigest()


def _reservation(ctx, p):
    from . import execution

    b = p["binding"]
    run = ctx.get("run", b["subject"]["run_id"])
    ctx.cas(run)
    res = delivery_policy.evaluate(ctx, b, p["decision_ids"])
    if not res["eligible"]:
        _deny(ctx, res)
    b = res["binding"]
    route = providers.destination_config(ctx.root, b["action"], b["target"], ctx.scope)
    if route is None:
        ctx.fail("policy_denied", "The provider route changed during reservation.")
    ident = _identity(route, b)
    old = ctx.db.execute(
        "SELECT delivery_id FROM effects WHERE workspace_id=? AND repository_id=? AND operation_identity=?",
        (*ctx.key, ident),
    ).fetchone()
    if old:
        previous = ctx.get("delivery", old[0])
        if previous["state"] != "cancelled":
            return previous
        origin = ctx.get("delivery-origin", old[0])
        # Older ledgers used version 2 for a first transition directly from requested.
        if not (origin.get("cancelled_before_dispatch") or previous["version"] == 2):
            return previous
        ctx.db.execute(
            "UPDATE effects SET operation_identity = operation_identity || ':cancelled:' || delivery_id "
            "WHERE workspace_id=? AND repository_id=? AND delivery_id=?",
            (*ctx.key, old[0]),
        )
    did = ctx.id("dl")
    doc = {
        "delivery_id": did,
        "version": 1,
        "state": "requested",
        "binding": b,
        "decision_ids": sorted(set(p["decision_ids"])),
        "requested_at": ctx.now,
    }
    ctx.db.execute(
        "INSERT INTO effects(workspace_id,repository_id,effect_id,delivery_id,operation_identity,state) VALUES(?,?,?,?,?,'pending')",
        (*ctx.key, did, did, ident),
    )
    ctx.put(
        "delivery-origin",
        did,
        {
            "version": 1,
            "principal": ctx.principal,
            "provider_config": route,
        },
    )
    ctx.put(
        "run",
        run["run_id"],
        dict(run, version=run["version"] + 1),
        "run.progressed",
        run_id=run["run_id"],
    )
    execution.offer_delivery(ctx, run["run_id"], did)
    return ctx.put("delivery", did, doc, "delivery.requested", run_id=run["run_id"])


def _ledger(ctx, did, state):
    ctx.db.execute(
        "UPDATE effects SET state=? WHERE workspace_id=? AND repository_id=? AND delivery_id=?",
        (state, *ctx.key, did),
    )


def handle(ctx, method, params):
    prefix = method.split(".")[0]
    if prefix == "artifact":
        return artifacts.handle(ctx, method, params)
    if prefix == "decision":
        return decisions.handle(ctx, method, params)
    if prefix == "evidence":
        return evidence.handle(ctx, method, params)
    if method == "delivery.evaluate":
        return delivery_policy.evaluate(ctx, params["binding"], params["decision_ids"])
    if method == "delivery.request":
        return _reservation(ctx, params)
    d = ctx.get("delivery", params["delivery_id"])
    if method == "delivery.get":
        return d
    if method == "delivery.cancel":
        ctx.cas(d)
        if d["state"] in TERMINAL:
            ctx.fail("invalid_state", "Delivery already has a terminal outcome.")
        state = "cancelled" if d["state"] == "requested" else "reconciling"
        origin = ctx.get("delivery-origin", d["delivery_id"])
        ctx.put(
            "delivery-origin",
            d["delivery_id"],
            dict(
                origin,
                cancel_requested=True,
                cancelled_before_dispatch=(state == "cancelled"),
                version=origin["version"] + 1,
            ),
        )
        _ledger(ctx, d["delivery_id"], state)
        return _save(ctx, d, state, reason=params["reason"])
    ctx.fail("unsupported_method", method)


def prepare_dispatch(ctx, delivery_id, lease=None):
    """Commit this transaction before passing the returned plan to providers.perform."""
    from . import execution

    d = ctx.get("delivery", delivery_id)
    origin = ctx.get("delivery-origin", delivery_id)
    run_id = d["binding"]["subject"]["run_id"]
    if lease is not None:
        ctx.require("work.execute")
        work = execution.validate_lease(ctx, lease, run_id)
        if work.get("delivery_id") != delivery_id:
            ctx.fail("policy_denied", "Lease cannot perform this delivery.")
    elif not ctx.has("delivery.dispatch"):
        ctx.fail("forbidden", "Dispatch needs an authorized delivery worker or broker.")
    plan = {
        "delivery": d,
        "scope": ctx.scope,
        "provider_config": origin["provider_config"],
        "scope_key": hashlib.sha256(json.dumps(ctx.key).encode()).hexdigest()[:20],
        "root": str(ctx.root),
        "repository": str(ctx.repository),
        "lookup_only": d["state"] != "requested",
        "terminal": d["state"] in TERMINAL,
    }
    github = origin["provider_config"]["id"] == "github"
    is_draft = d["binding"]["action"] == "pull_request"
    phase_of = providers.draft_phase if is_draft else providers.merge_phase
    resumable = (None, "branch", "branch_ready") if is_draft else ("preflight",)
    if github and plan["lookup_only"] and not plan["terminal"]:
        phase = phase_of(plan)
        if phase in ("stopped", "rejected"):
            state = "cancelled" if phase == "stopped" else "failed"
            _ledger(ctx, delivery_id, state)
            plan.update(
                terminal=True,
                delivery=_save(
                    ctx, d, state, reason="Provider preflight ended before submission."
                ),
            )
        elif phase in resumable and not (ctx.root / "restore-paused").exists():
            if origin.get("cancel_requested"):
                if phase_of(plan, (phase, "stopped")):
                    _ledger(ctx, delivery_id, "cancelled")
                    reason = (
                        "Draft creation stopped. The proposal branch may remain."
                        if is_draft
                        else "Merge stopped before submission."
                    )
                    plan.update(
                        terminal=True,
                        delivery=_save(ctx, d, "cancelled", reason=reason),
                    )
            else:
                plan["lookup_only"] = False
    if plan["terminal"] or plan["lookup_only"]:
        return plan
    caps = set(ctx.authority(origin["principal"]))
    res = delivery_policy.evaluate(ctx, d["binding"], d["decision_ids"], caps)
    if (
        providers.destination_config(
            ctx.root, d["binding"]["action"], d["binding"]["target"], ctx.scope
        )
        != origin["provider_config"]
        or not ({"*", "delivery.request"} & caps)
        or not res["eligible"]
        or res["binding"] != d["binding"]
    ):
        if d["state"] != "requested" and github:
            phase = phase_of(plan)
            if phase not in resumable or not phase_of(plan, (phase, "stopped")):
                plan["lookup_only"] = True
                return plan
        _ledger(ctx, delivery_id, "cancelled")
        reason = (
            "Effect authority changed before dispatch."
            if not res["reasons"]
            else res["reasons"][0]["message"]
        )
        plan.update(delivery=_save(ctx, d, "cancelled", reason=reason), terminal=True)
        return plan
    if d["binding"]["action"] in ("deploy", "rollback"):
        release = d["binding"]["release_digest"]
        subject = d["binding"]["subject"]
        current = [
            a
            for a in ctx.records("artifact")
            if a["run_id"] == subject["run_id"]
            and a["sha256"] == release
            and artifacts.get_artifact(ctx, a["artifact_id"])["state"] == "ready"
        ]
        if d["binding"]["action"] == "deploy" and not current:
            _ledger(ctx, delivery_id, "failed")
            plan.update(
                delivery=_save(
                    ctx,
                    d,
                    "failed",
                    reason="No available release artifact matches the approved digest on this run.",
                ),
                terminal=True,
            )
            return plan
        if d["binding"]["action"] == "deploy":
            plan["release_bytes"] = artifacts.read_bytes(ctx, current[0]["artifact_id"])
    if github and not is_draft and d["state"] == "requested":
        initialized = providers.merge_phase(plan, (None, "preflight"))
        if not initialized and providers.merge_phase(plan) != "preflight":
            plan["lookup_only"] = True
    _ledger(ctx, delivery_id, "issuing")
    plan["delivery"] = _save(ctx, d, "executing")
    return plan


def complete_dispatch(ctx, delivery_id, observation):
    d = ctx.get("delivery", delivery_id)
    if d["state"] in TERMINAL:
        return d
    if d["state"] not in ("executing", "reconciling"):
        ctx.fail("invalid_state", "No authorized dispatch for this observation.")
    if observation["state"] != "succeeded":
        state = observation["state"]
        if state not in ("reconciling", "failed"):
            ctx.fail("invalid_state", "Unexpected provider observation.")
        if state == d["state"] and observation.get("reason") == d.get("reason"):
            return d
        _ledger(ctx, delivery_id, state)
        return _save(
            ctx,
            d,
            state,
            reason=observation.get("reason", "Provider outcome is unknown."),
        )
    b = d["binding"]
    subject = b["subject"]
    receipt = observation.get("receipt")
    if b["action"] == "patch" and observation.get("receipt") is None:
        patch = observation.get("patch")
        if not isinstance(patch, bytes):
            ctx.fail(
                "receipt_mismatch", "The patch adapter must return immutable bytes."
            )
        art = artifacts.store(
            ctx,
            subject["run_id"],
            patch,
            "text/x-patch",
            "Change from " + subject["base"][:12] + " to " + subject["candidate"][:12],
        )
        aid = art["artifact_id"]
        receipt = {
            "provider": "git-patch",
            "effect_key": delivery_id,
            "provider_receipt": aid,
            "result_ref": "kiros:artifact/" + aid,
            "action": "patch",
            "observed_at": ctx.now,
            "patch_artifact_id": aid,
        }
    if (
        not receipt
        or receipt["effect_key"] != delivery_id
        or receipt["action"] != b["action"]
    ):
        ctx.fail("receipt_mismatch", "Observation does not match the reserved effect.")
    if b["action"] == "patch" and observation.get("receipt") is not None:
        aid = receipt.get("patch_artifact_id")
        art = artifacts.get_artifact(ctx, aid)
        if art["run_id"] != subject["run_id"] or art["state"] != "ready":
            ctx.fail(
                "receipt_mismatch", "Patch artifact is unavailable on the bound run."
            )
        expected = providers.patch_bytes(ctx.repository, subject)
        if artifacts.read_bytes(ctx, aid) != expected:
            ctx.fail(
                "receipt_mismatch", "Patch does not reproduce the bound Git delta."
            )
    if (
        b["action"] == "pull_request"
        and receipt.get("observed_revision") != subject["candidate"]
    ):
        ctx.fail("receipt_mismatch", "Provider observed a different candidate.")
    if (
        b["action"] in ("deploy", "rollback")
        and receipt.get("release_digest") != b["release_digest"]
    ):
        ctx.fail("receipt_mismatch", "Provider observed a different release.")
    _ledger(ctx, delivery_id, "confirmed")
    return _save(
        ctx,
        d,
        "succeeded",
        receipt=receipt,
        provider_receipt=receipt["provider_receipt"],
        result_ref=receipt["result_ref"],
    )


def finish_delivery(ctx, work, params):
    d = ctx.get("delivery", work["delivery_id"])
    outcome = params["outcome"]
    if outcome == "completed":
        if d["state"] != "succeeded" or params.get("receipt") != d.get("receipt"):
            ctx.fail(
                "receipt_mismatch",
                "The trusted delivery gate has not observed this receipt.",
            )
    elif outcome == "unknown" and d["state"] == "executing":
        _ledger(ctx, d["delivery_id"], "reconciling")
        _save(ctx, d, "reconciling", reason=params["summary"])

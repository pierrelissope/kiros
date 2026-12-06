"""Scoped product decisions, delivery approvals and explicit policy exceptions."""

from .artifacts import instant
from .evidence import subject_of


def get(ctx, did):
    d = ctx.get("decision", did)
    if d["state"] in ("open", "approved") and instant(d["expires_at"]) <= instant(
        ctx.now
    ):
        return dict(d, state="expired")
    if "binding" in d and d["state"] in ("open", "approved"):
        r = ctx.get("run", d["run_id"])
        obj = ctx.get("objective", r["objective_id"])
        if (
            subject_of(r) != d["binding"]["subject"]
            or obj["objective_revision"] != r["objective_revision"]
        ):
            return dict(d, state="superseded")
    return d


def handle(ctx, method, p):
    from .execution import inputs

    if method == "decision.request":
        run = ctx.get("run", p["run_id"])
        obj = ctx.get("objective", run["objective_id"])
        if instant(p["expires_at"]) <= instant(ctx.now):
            ctx.fail("invalid_state", "Choose a future expiry.")
        if p["purpose"] in ("delivery", "exception"):
            binding = p.get("binding")
            policy = inputs(ctx, run["run_id"])["policy"]
            if (
                not binding
                or binding["subject"] != subject_of(run)
                or obj["objective_revision"] != run["objective_revision"]
                or binding["policy_digest"] != run["pins"]["policy_digest"]
            ):
                ctx.fail(
                    "stale_subject",
                    "Approval must address the current subject and policy.",
                )
            if (
                policy["approval_max_age_seconds"] is not None
                and (instant(p["expires_at"]) - instant(ctx.now)).total_seconds()
                > policy["approval_max_age_seconds"]
            ):
                ctx.fail(
                    "policy_denied", "Requested approval exceeds the policy lifetime."
                )
            if p["purpose"] == "exception":
                checks = inputs(ctx, run["run_id"])["profile"]["checks"]
                if not p.get("waiver_ids") or any(
                    not checks.get(i, {}).get("can_waive") for i in p["waiver_ids"]
                ):
                    ctx.fail("policy_denied", "An exception must name waivable checks.")
        did = ctx.id("dec")
        d = dict(p, decision_id=did, state="open", version=1)
        return ctx.put("decision", did, d, "decision.requested", run_id=run["run_id"])
    d = get(ctx, p["decision_id"])
    if method == "decision.get":
        return d
    ctx.cas(d)
    if d["state"] == "expired":
        ctx.fail("grant_expired", "Decision expired.")
    if method == "decision.revoke":
        if d["state"] not in ("open", "approved"):
            ctx.fail(
                "invalid_state", "Only an open or approved decision can be revoked."
            )
        updated = dict(d, state="revoked", justification=p["reason"])
    else:
        if d["state"] == "superseded":
            ctx.fail("stale_subject", "The decision no longer matches the current run.")
        if d["state"] != "open":
            ctx.fail("invalid_state", "Decision has already been resolved.")
        if d.get("assigned_to") and d["assigned_to"] != ctx.principal:
            ctx.fail("policy_denied", "Decision belongs to another decision owner.")
        if (
            p["answer"] == "approve"
            and d.get("choices")
            and p.get("choice") not in d["choices"]
        ):
            ctx.fail("invalid_request", "Select one of the offered choices.")
        if "choice" in p and p["choice"] not in d.get("choices", []):
            ctx.fail("invalid_request", "Choice was not offered.")
        if d["purpose"] == "exception" and not (
            {"decision.waive", "*"} & ctx.capabilities
        ):
            ctx.fail("policy_denied", "Exception resolution requires waiver authority.")
        updated = dict(
            d,
            state="approved" if p["answer"] == "approve" else "rejected",
            justification=p["justification"],
        )
        if "choice" in p:
            updated["choice"] = p["choice"]
        ctx.put(
            "decision-origin",
            d["decision_id"],
            {
                "version": 1,
                "roles": sorted(
                    c[5:] for c in ctx.capabilities if c.startswith("role:")
                ),
                "owner": "*" in ctx.capabilities,
            },
        )
    updated.update(version=d["version"] + 1, actor=ctx.principal, resolved_at=ctx.now)
    result = ctx.put(
        "decision",
        d["decision_id"],
        updated,
        "decision." + updated["state"],
        run_id=d["run_id"],
    )
    return result

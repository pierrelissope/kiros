"""Scoped observations, improvement decisions and denominators for recurrence."""

import hashlib
from collections import defaultdict
from datetime import datetime

from .core import canonical


def instant(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def within(value, params):
    stamp = instant(value)
    return (not params.get("from") or instant(params["from"]) <= stamp) and (
        not params.get("until") or stamp < instant(params["until"])
    )


def matches(doc, params, fields):
    return all(field not in params or params[field] == doc[field] for field in fields)


def share(ctx, audience, run):
    if audience == "workspace" and not ctx.has("friction.share.workspace"):
        ctx.fail(
            "audience_denied", "Sharing at workspace scope requires an explicit grant."
        )
    ctx.get("run", run)


def groups(ctx, params):
    if (
        "from" in params
        and "until" in params
        and instant(params["from"]) >= instant(params["until"])
    ):
        ctx.fail(
            "invalid_request",
            "The end of the observation window must follow its start.",
        )
    reports = defaultdict(list)
    opportunities = defaultdict(list)
    for doc in ctx.records("friction"):
        if matches(doc, params, ("cause", "cohort", "audience")):
            meta = ctx.get("friction_meta", doc["friction_id"])
            if within(meta["created_at"], params):
                reports[doc["cause"], doc["cohort"]].append(doc)
    for doc in ctx.records("opportunity"):
        if matches(doc, params, ("cause", "cohort", "audience")) and within(
            doc["recorded_at"], params
        ):
            opportunities[doc["cause"], doc["cohort"]].append(doc)
    population = {
        r["run_id"] for r in ctx.records("run") if within(r["created_at"], params)
    }
    result = []
    for key in sorted(set(reports) | set(opportunities)):
        observed = opportunities[key]
        eligible = {entry["run_id"] for entry in observed if entry["eligible"]}
        affected = {entry["run_id"] for entry in reports[key]}
        covered = {entry["run_id"] for entry in observed}
        coverage = "unknown"
        if covered:
            coverage = "complete" if population == covered else "partial"
        result.append(
            {
                "cause": key[0],
                "cohort": key[1],
                "reports": len(reports[key]),
                "affected_runs": len(affected),
                "observed_eligible_runs": len(eligible),
                "affected_eligible_runs": len(affected & eligible),
                "high_impact_reports": sum(
                    item["impact"] == "high" for item in reports[key]
                ),
                "coverage": coverage,
            }
        )
    return ctx.page(result, params)


def handle(ctx, method, params):
    if method == "friction.groups":
        return groups(ctx, params)
    if method == "friction.list":
        filters = {"archived": False, **params}
        return ctx.page(
            [
                doc
                for doc in ctx.records("friction")
                if matches(
                    doc, filters, ("cause", "cohort", "impact", "state", "archived")
                )
            ],
            params,
        )
    if method == "friction.record":
        share(ctx, params["audience"], params["run_id"])
        identity = ctx.id("fr")
        if params["audience"] == "personal":
            ctx.restrict("friction", identity, [ctx.principal])
        doc = dict(
            params, friction_id=identity, version=1, state="open", archived=False
        )
        ctx.put(
            "friction_meta",
            identity,
            {
                "created_at": ctx.now,
                "run_id": params["run_id"],
                "author": ctx.principal,
            },
        )
        return ctx.put("friction", identity, doc, "friction.recorded", params["run_id"])
    if method == "friction.observe":
        share(ctx, params["audience"], params["run_id"])
        identity_fields = [params[k] for k in ("run_id", "cause", "cohort", "audience")]
        if params["audience"] == "personal":
            identity_fields.append(ctx.principal)
        identity = (
            "opp-" + hashlib.sha256(canonical(identity_fields).encode()).hexdigest()
        )
        result = {
            "observation_id": identity,
            "run_id": params["run_id"],
            "recorded": True,
        }
        previous = ctx.find("opportunity", identity)
        if previous:
            if previous["eligible"] != params["eligible"]:
                ctx.fail(
                    "observation_conflict",
                    "This run already has a different opportunity verdict.",
                )
            return result
        if params["audience"] == "personal":
            ctx.restrict("opportunity", identity, [ctx.principal])
        ctx.put(
            "opportunity",
            identity,
            dict(params, observation_id=identity, recorded_at=ctx.now),
        )
        run = ctx.get("run", params["run_id"])
        event = ctx.emit(
            "run",
            params["run_id"],
            run["version"],
            "run.opportunity_recorded",
            params["run_id"],
        )
        if params["audience"] == "personal":
            ctx.restrict("event", event["event_id"], [ctx.principal])
        return result

    identity = params["friction_id"]
    doc = ctx.get("friction", identity)
    if method == "friction.get":
        return doc
    ctx.cas(doc)
    if method == "friction.archive":
        doc.update(archived=params["archived"], archive_reason=params["reason"])
        event = "friction.archived" if params["archived"] else "friction.restored"
    else:
        state = params["state"]
        remedy = ctx.get("objective", params["improvement_objective_id"])
        meta = ctx.get("friction_meta", identity)
        allowed = {
            "open": {"addressed"},
            "addressed": {"confirmed", "reopened"},
            "confirmed": {"reopened"},
            "reopened": {"addressed"},
        }
        if state not in allowed[doc["state"]]:
            ctx.fail(
                "invalid_state",
                "This transition is unavailable from the current improvement state.",
            )
        if (
            state == "confirmed"
            and doc.get("improvement_objective_id") != remedy["objective_id"]
        ):
            ctx.fail(
                "invalid_state", "Confirmation must evaluate the addressed improvement."
            )
        for evidence_id in params["followup_evidence_ids"]:
            evidence = ctx.get("evidence", evidence_id)
            if state == "confirmed":
                run_id = evidence["subject"]["run_id"]
                run = ctx.get("run", run_id)
                observed = any(
                    o["run_id"] == run_id
                    and o["eligible"]
                    and o["cause"] == doc["cause"]
                    and o["cohort"] == doc["cohort"]
                    for o in ctx.records("opportunity")
                )
                if (
                    run_id == doc["run_id"]
                    or instant(run["created_at"]) <= instant(meta["addressed_at"])
                    or evidence["check"]["verdict"] != "pass"
                    or not observed
                ):
                    ctx.fail(
                        "invalid_state",
                        "Confirmation needs passing evidence on a later eligible run.",
                    )
        if state == "addressed":
            meta["addressed_at"] = ctx.now
            ctx.put("friction_meta", identity, meta)
        doc.update(
            state=state,
            improvement_objective_id=remedy["objective_id"],
            followup_evidence_ids=params["followup_evidence_ids"],
        )
        event = "friction." + state
    doc["version"] += 1
    return ctx.put("friction", identity, doc, event, doc["run_id"])

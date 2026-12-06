"""Grant, renew, fence and settle individual worker attempts."""

import json
from datetime import timedelta

from . import execution as ex
from . import git_material


def attempt_for(data, work_id, generation):
    return next(
        (
            a
            for a in data["attempts"]
            if a["work_id"] == work_id and a["generation"] == generation
        ),
        None,
    )


def public_claim(ctx, run, data, u, lease):
    spec = u["spec"]
    sub = run.get("verify_subject")
    if not sub and run["candidate"]:
        sub = git_material.subject(run, run["candidate"])
    item = {
        "work_id": lease["work_id"],
        "run_id": run["run_id"],
        "unit_id": spec["unit_id"],
        "kind": spec["kind"],
        "pins": run["pins"],
        "objective_revision": run["objective_revision"],
        "capabilities": spec["required_capabilities"],
        "criterion_ids": spec["criterion_ids"],
        "lease": lease,
        "playbook": run["playbook"],
    }
    attempt = attempt_for(data, lease["work_id"], lease["generation"])
    item["reserved_microusd"] = attempt["reserved_microusd"]
    if spec["kind"] == "deliver":
        item["delivery_id"] = spec["unit_id"][len("deliver-") :]
    if sub:
        item["subject"] = sub
        material = ex.state(ctx, sub["run_id"])["materials"].get(sub["candidate"])
        if material:
            item["material"] = git_material.visible(ctx, material)
    failure = data.get("unit_failures", {}).get(spec["unit_id"])
    if failure:
        item["last_failure"] = failure
    item["assignment"] = spec
    results = data.get("unit_results", {})
    item["dependency_summaries"] = {
        unit_id: results[unit_id]
        for unit_id in spec["depends_on"]
        if unit_id in results
    }
    checkpoints = [
        a["latest_checkpoint"]
        for a in data["attempts"]
        if a["unit_id"] == spec["unit_id"] and "latest_checkpoint" in a
    ]
    if checkpoints:
        item["resume_checkpoint"] = checkpoints[-1]
    return item


def locate(ctx, work_id, rid=None):
    runs = [ctx.get("run", rid)] if rid is not None else ctx.records("run")
    for run in runs:
        data = ex.state(ctx, run["run_id"])
        found = next((a for a in data["attempts"] if a["work_id"] == work_id), None)
        if found:
            unit = next(
                u for u in data["units"] if u["spec"]["unit_id"] == found["unit_id"]
            )
            return run, data, unit
    ctx.fail("not_found", "Unknown work")


def active(ctx, proof, rid=None):
    run, data, u = locate(ctx, proof["work_id"], rid)
    lease = data["leases"].get(u["spec"]["unit_id"])
    elapsed = (ex.moment(ctx.now) - ex.moment(run["created_at"])).total_seconds()
    grant = enrollment(ctx)
    revoked = "*" not in ctx.capabilities and u["spec"]["kind"] not in grant.get(
        "kinds", []
    )
    if (
        revoked
        or (u["spec"]["kind"] != "deliver" and elapsed >= run["limits"]["wall_seconds"])
        or not lease
        or any(lease[k] != proof[k] for k in ("work_id", "lease_id", "generation"))
        or u["active_owner"] != ctx.principal
        or ex.moment(lease["expires_at"]) <= ex.moment(ctx.now)
    ):
        ctx.fail("lease_lost", "The worker lease is no longer live for this principal")
    from .pool import governed

    token = data.get("pool_tickets", {}).get(
        f"{proof['work_id']}/{proof['generation']}"
    )
    governed(
        ctx,
        token,
        proof["work_id"],
        proof["generation"],
        renew=ctx.request.get("method") == "work.renew",
    )
    return run, data, u, public_claim(ctx, run, data, u, lease)


def release(ctx, data, u, state):
    lease = data["leases"].pop(u["spec"]["unit_id"])
    a = attempt_for(data, lease["work_id"], lease["generation"])
    a.update(state=state, finished_at=ctx.now)
    u.update(state="queued", active_owner=None)


def fence(ctx, run, data):
    for u in data["units"]:
        if u["spec"]["unit_id"] in data["leases"]:
            release(ctx, data, u, "cancelled")


def expire(ctx, run, data):
    changed = False
    for u in data["units"]:
        lease = data["leases"].get(u["spec"]["unit_id"])
        if lease and ex.moment(lease["expires_at"]) <= ex.moment(ctx.now):
            release(ctx, data, u, "expired")
            changed = True
    elapsed = (ex.moment(ctx.now) - ex.moment(run["created_at"])).total_seconds()
    if (
        run["state"] not in ex.TERMINAL | {"paused"}
        and elapsed >= run["limits"]["wall_seconds"]
    ):
        fence(ctx, run, data)
        run.update(state="failed", reason="Run wall-clock limit elapsed")
        changed = True
    return changed


def unblock(ctx, run, data):
    changed = False
    for u in data["units"]:
        ids = u["blocking_decision_ids"]
        if u["state"] == "waiting" and ids:
            decisions = [ctx.find("decision", did) for did in ids]
            if all(
                d
                and d["state"] == "approved"
                and ex.moment(d["expires_at"]) > ex.moment(ctx.now)
                for d in decisions
            ):
                u.update(state="queued", blocking_decision_ids=[])
                u.pop("wait_reason", None)
                changed = True
    if changed:
        ex.save(ctx, run, data, "run.progressed")


def enrollment(ctx):
    path = ctx.root / "worker-grants.json"
    grants = {}
    if path.exists():
        grants = (
            json.loads(path.read_text()).get("principals", {}).get(ctx.principal, {})
        )
    return grants


def deadline(ctx):
    return (
        (ex.moment(ctx.now) + timedelta(seconds=90)).isoformat().replace("+00:00", "Z")
    )


def claim(ctx, p):
    from .pool import governed

    governed(ctx, p.get("pool_ticket"))
    grants = enrollment(ctx)
    allowed_kinds = set(p["kinds"]) & set(
        grants.get("kinds", p["kinds"] if "*" in ctx.capabilities else [])
    )
    offered = set(p["capabilities"])
    runtime_filter = {c[8:] for c in offered if c.startswith("runtime:")}
    admitted = offered & set(
        grants.get("capabilities", offered if "*" in ctx.capabilities else [])
    )
    quote = grants.get("reservation_microusd")
    if quote is not None and (type(quote) is not int or quote < 0):
        ctx.fail("invalid_state", "Invalid pricing enrollment")
    # Admission limits include hidden work. Only a scoped yes/no is projected to this caller.
    all_runs = [
        json.loads(row[0])
        for row in ctx.db.execute(
            "SELECT document FROM resources WHERE workspace_id=? AND repository_id=? AND kind='run'",
            ctx.key,
        )
    ]
    runs = sorted(ctx.records("run"), key=lambda r: (r["created_at"], r["run_id"]))
    for run in runs:
        data = ex.state(ctx, run["run_id"])
        if expire(ctx, run, data):
            ex.save(ctx, run, data, "work.expired")
        if run["state"] in ("paused", "failed", "cancelled"):
            continue
        unblock(ctx, run, data)
        limits = run["limits"]
        if runtime_filter and run["runtime"] not in runtime_filter:
            continue
        if (
            grants.get("runtimes") is not None
            and run["runtime"] not in grants["runtimes"]
        ):
            continue
        if len(data["leases"]) >= limits["active_workers_per_run"]:
            continue
        if (
            run["state"] != "running"
            and sum(
                bool(ex.state(ctx, other["run_id"])["leases"]) for other in all_runs
            )
            >= limits["active_runs"]
        ):
            continue
        active_kinds = {
            u["spec"]["kind"]
            for u in data["units"]
            if u["spec"]["unit_id"] in data["leases"]
        }
        for u in data["units"]:
            spec = u["spec"]
            if (
                u["state"] != "queued"
                or spec["kind"] not in allowed_kinds
                or not ex.eligible(data, u)
                or (
                    spec["kind"] == "implement"
                    and active_kinds & {"implement", "verify", "review"}
                )
                or (
                    spec["kind"] in {"verify", "review"} and "implement" in active_kinds
                )
            ):
                continue
            if (
                not set(spec["required_capabilities"]) <= admitted
                or spec.get("owner", ctx.principal) != ctx.principal
                or (run["state"] in ex.TERMINAL and spec["kind"] != "deliver")
            ):
                continue
            if spec["kind"] != "deliver" and not dependencies_ready(ctx, run):
                reason = "dependency_pending: the required merge commit is missing from the pinned baseline"
                if run.get("reason") != reason:
                    run["reason"] = reason
                    ex.save(ctx, run, data, "work.blocked")
                continue
            if spec["kind"] in ("review", "verify") and not (
                run["candidate"] or run.get("verify_subject")
            ):
                continue
            if u["attempts"] > limits["repair_attempts"]:
                u.update(state="failed", wait_reason="Attempt limit reached")
                ex.save(ctx, run, data, "work.attempts_exhausted")
                continue
            cap = limits["cost_limit_microusd"]
            if cap is not None:
                total = 0
                breached = False
                for other in all_runs:
                    if other["objective_id"] == run["objective_id"]:
                        ledger = ex.state(ctx, other["run_id"])
                        b = ex.budget(other, ledger)
                        total += b["consumed_microusd"] + b["reserved_microusd"]
                        breached |= (
                            bool(ledger.get("overrun"))
                            and other["pins"]["policy_digest"]
                            == run["pins"]["policy_digest"]
                        )
                if quote is None or total + quote > cap or breached:
                    reason = "budget_unavailable: enroll an enforceably priced worker or adjust the authorized budget"
                    if run.get("reason") != reason:
                        run["reason"] = reason
                        ex.save(ctx, run, data, "work.budget_unavailable")
                    continue
            prior = [a for a in data["attempts"] if a["unit_id"] == spec["unit_id"]]
            wid = prior[-1]["work_id"] if prior else ctx.id("work")
            gen = u["attempts"] + 1
            token = p.get("pool_ticket")
            if token:
                governed(ctx, token, wid, gen, renew=True)
                data.setdefault("pool_tickets", {})[f"{wid}/{gen}"] = token
            if grants.get("mediated") is True and "isolation:mediated" in offered:
                data.setdefault("mediated", []).append(f"{wid}/{gen}")
            lease = {
                "work_id": wid,
                "lease_id": ctx.id("lease"),
                "generation": gen,
                "expires_at": deadline(ctx),
            }
            data["leases"][spec["unit_id"]] = lease
            data["attempts"].append(
                {
                    "work_id": wid,
                    "unit_id": spec["unit_id"],
                    "generation": gen,
                    "actor": ctx.principal,
                    "started_at": ctx.now,
                    "state": "leased",
                    "reserved_microusd": quote or 0,
                    "usage": None,
                }
            )
            data["reservations"][f"{wid}/{gen}"] = quote or 0
            if quote is not None:
                data.setdefault("quoted", []).append(f"{wid}/{gen}")
            u.update(state="running", attempts=gen, active_owner=ctx.principal)
            run.pop("reason", None)
            ex.save(ctx, run, data, "work.claimed")
            return {"work": public_claim(ctx, run, data, u, lease), "retry_after_ms": 0}
    return {"work": None, "retry_after_ms": 1000}


def dependencies_ready(ctx, run):
    from .objectives import get_revision

    spec = get_revision(ctx, run["objective_id"], run["objective_revision"])["spec"]
    for dependency in spec.get("depends_on", []):
        achieved = False
        for delivery in ctx.records("delivery"):
            binding = delivery.get("binding", {})
            if (
                delivery["state"] == "succeeded"
                and binding.get("subject", {}).get("objective_id") == dependency
                and binding.get("action") == "merge"
            ):
                receipt = delivery.get("receipt", {})
                revision = receipt.get("observed_revision")
                if (
                    revision
                    and git_material.oid(ctx.repository, revision)
                    and not git_material.git(
                        ctx.repository,
                        "merge-base",
                        "--is-ancestor",
                        revision,
                        run["base"],
                        check=False,
                    ).returncode
                ):
                    achieved = True
                    break
        if not achieved:
            return False
    return True


def meter(ctx, data, a, usage, final=False, provider=False):
    key = f"{a['work_id']}/{a['generation']}"
    worker_readings = data.setdefault("settled_worker_readings", {})
    settled = key in worker_readings
    actual_charge = provider and usage["basis"] == "metered"
    if actual_charge and not settled:
        worker_readings[key] = a["usage"]
    else:
        old = worker_readings[key] if settled and not provider else a["usage"]
        if (
            old
            and usage != old
            and (
                usage["sequence"] <= old["sequence"]
                or any(
                    old[k] is not None and (usage[k] is None or usage[k] < old[k])
                    for k in (
                        "elapsed_ms",
                        "cost_microusd",
                        "input_tokens",
                        "output_tokens",
                    )
                )
            )
        ):
            ctx.fail(
                "usage_conflict", "Usage observations must be monotone and idempotent"
            )
        if settled and not actual_charge:
            if not provider:
                worker_readings[key] = usage
            return
    a["usage"] = usage
    data["reservations"][key] = max(
        0, a["reserved_microusd"] - (usage["cost_microusd"] or 0)
    )
    if (
        key in data.get("quoted", [])
        and (usage["cost_microusd"] or 0) > a["reserved_microusd"]
    ):
        data["overrun"] = True
    if final and usage["basis"] == "metered":
        data["reservations"][key] = 0


def renew(ctx, run, data, u, item, p):
    a = attempt_for(data, item["work_id"], item["lease"]["generation"])
    result = {}
    if p.get("export_baseline"):
        if (
            item["kind"] == "deliver"
            or item.get("material", {}).get("state", "available") != "available"
        ):
            ctx.fail(
                "material_unavailable",
                "The required material is unavailable to this worker",
            )
        if item.get("subject"):
            ctx.get("run", item["subject"]["run_id"])
        result["material"] = git_material.export_baseline(ctx, run, data)
    if "usage" in p:
        meter(ctx, data, a, p["usage"])
    entry = p.get("checkpoint")
    if entry:
        prior = a.get("latest_checkpoint", {}).get("entry", {})
        if entry != prior:
            if entry["sequence"] != prior.get("sequence", 0) + 1:
                ctx.fail(
                    "checkpoint_conflict",
                    "Checkpoint sequence must be the next sequence",
                )
            if entry["base"] != run["base"] or (
                entry["candidate"] is not None
                and entry["candidate"] not in data["materials"]
                and entry["candidate"] != run.get("verify_subject", {}).get("candidate")
            ):
                ctx.fail(
                    "stale_subject", "Checkpoint does not match an accepted subject"
                )
            for aid in entry["artifact_ids"]:
                artifact = ctx.get("artifact", aid)
                if artifact["run_id"] != run["run_id"] or artifact["state"] != "ready":
                    ctx.fail("artifact_gone", "Checkpoint artifact is unavailable")
            a["latest_checkpoint"] = {
                "run_id": run["run_id"],
                "unit_id": item["unit_id"],
                "work_id": item["work_id"],
                "generation": a["generation"],
                "recorded_at": ctx.now,
                "entry": entry,
            }
        result["checkpoint"] = a["latest_checkpoint"]
    lease = data["leases"][item["unit_id"]]
    lease["expires_at"] = deadline(ctx)
    ex.save(ctx, run, data, "work.checkpointed" if entry else "work.renewed")
    return {**lease, **result}


def finish(ctx, run, data, u, item, p):
    a = attempt_for(data, item["work_id"], item["lease"]["generation"])
    meter(ctx, data, a, p["usage"], final=True)
    s = p["outcome"]
    if item["kind"] == "deliver":
        from .delivery import finish_delivery

        finish_delivery(ctx, item, p)
    evidence_ids = p.get("evidence_ids", [])
    for eid in evidence_ids:
        evidence = ctx.get("evidence", eid)
        sub = evidence["subject"]
        expected = run.get("verify_subject") or git_material.subject(
            run, run["candidate"]
        )
        if sub != expected:
            ctx.fail(
                "stale_subject", "Evidence does not address the exact finishing subject"
            )
    for did in p.get("blocking_decision_ids", []):
        if ctx.get("decision", did)["run_id"] != run["run_id"]:
            ctx.fail("not_found", "Decision is outside this run")
    if "findings" in p:
        findings = p["findings"]
        if not set(findings["evidence_ids"]) <= set(evidence_ids):
            ctx.fail("invalid_request", "Findings must refer to the attached evidence")
        for aid in findings["artifact_ids"]:
            if ctx.get("artifact", aid)["run_id"] != run["run_id"]:
                ctx.fail("not_found", "Findings artifact is outside this run")
        if findings["kind"] == "existing_fix" and (
            not findings["evidence_ids"] or not findings.get("fixed_revision")
        ):
            ctx.fail(
                "invalid_request",
                "An existing fix requires an observed revision and evidence",
            )
        data["findings"] = findings
        data.setdefault("unit_artifacts", {})[item["unit_id"]] = findings[
            "artifact_ids"
        ]
    data["leases"].pop(item["unit_id"])
    a.update(state=s, finished_at=ctx.now)
    if s == "failed":
        data.setdefault("unit_failures", {})[item["unit_id"]] = {
            "summary": p["summary"],
            "evidence_ids": evidence_ids,
        }
    u.update(
        state={
            "completed": "completed",
            "blocked": "waiting",
            "unknown": "waiting",
            "failed": "failed",
        }[s],
        active_owner=None,
        evidence_ids=evidence_ids,
        blocking_decision_ids=p.get("blocking_decision_ids", []),
    )
    if (
        s == "failed"
        and item["kind"] in ("investigate", "implement")
        and u["attempts"] <= run["limits"]["repair_attempts"]
    ):
        u["state"] = "queued"
        run["reason"] = (
            "Retry the failed unit within its admitted attempt budget: "
            + p["summary"][:400]
        )
    if s in ("blocked", "unknown"):
        u["wait_reason"] = p.get("wait_reason", p["summary"])
    if s == "completed":
        data.setdefault("unit_results", {})[item["unit_id"]] = p["summary"]
    data["last_summary"] = p["summary"]
    ex.save(ctx, run, data, "work.finished")
    return {"work_id": item["work_id"], "recorded": True}


def handle(ctx, method, p):
    if method == "work.claim":
        return claim(ctx, p)
    if method == "work.history":
        ctx.get("run", p["run_id"])
        data = ex.state(ctx, p["run_id"])
        items = [
            a
            for a in data["attempts"]
            if a["unit_id"] == p.get("unit_id", a["unit_id"])
        ]
        return ctx.page(items, p)
    if method == "usage.reconcile":
        run, data, u = locate(ctx, p["work_id"])
        a = attempt_for(data, p["work_id"], p["generation"])
        if not a:
            ctx.fail("not_found", "Unknown generation")
        receipt = p["provider_receipt"]
        invoice = {
            "work_id": p["work_id"],
            "generation": p["generation"],
            "usage": p["usage"],
        }
        old = ctx.find("usage-invoice", receipt)
        if old is not None and old != invoice:
            ctx.fail(
                "usage_conflict",
                "Provider receipt already settles another usage observation",
            )
        if old is not None:
            return ex.budget(run, data, ctx)
        meter(ctx, data, a, p["usage"], final=True, provider=True)
        ctx.put("usage-invoice", receipt, invoice)
        ex.save(ctx, run, data, "usage.reconciled")
        return ex.budget(run, data, ctx)
    run, data, u, item = active(ctx, p["lease"])
    if method == "work.renew":
        return renew(ctx, run, data, u, item, p)
    return finish(ctx, run, data, u, item, p)

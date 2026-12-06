"""Transactional run admissions, plans, progress and scoped immutable inputs."""

import base64
import hashlib
import json
import re
import subprocess
from datetime import datetime

from . import git_material
from .database import json_field

ACTIONS = ("patch", "pull_request", "merge", "deploy")
TERMINAL = {"completed", "failed", "cancelled"}


def moment(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def state(ctx, run_id):
    row = ctx.db.execute(
        "SELECT document FROM execution_state WHERE workspace=? AND repository=? AND run=?",
        (*ctx.key, run_id),
    ).fetchone()
    if not row:
        ctx.fail("not_found", "Execution state is unavailable")
    return json.loads(row[0])


def store(ctx, run_id, data):
    ctx.db.execute(
        "INSERT INTO execution_state VALUES(?,?,?,?) ON CONFLICT(workspace,repository,run) DO UPDATE SET document=excluded.document",
        (*ctx.key, run_id, json.dumps(data, separators=(",", ":"))),
    )


def inputs(ctx, run_id):
    return {k: json.loads(v) for k, v in state(ctx, run_id)["inputs"].items()}


def candidate_author(ctx, run_id, candidate=None):
    if not candidate:
        candidate = ctx.get("run", run_id)["candidate"]
    return state(ctx, run_id)["authors"].get(candidate)


def new_unit(spec):
    return {
        "spec": spec,
        "state": "queued",
        "attempts": 0,
        "active_owner": None,
        "blocking_decision_ids": [],
        "evidence_ids": [],
    }


def budget(run, data, ctx=None):
    cap = run["limits"]["cost_limit_microusd"]
    spent = reserved = unpriced = 0
    ledgers = [data]
    if ctx:
        others = ctx.db.execute(
            f"""SELECT e.document FROM execution_state e JOIN resources r
            ON r.workspace_id=e.workspace AND r.repository_id=e.repository AND r.kind='run' AND r.resource_id=e.run
            WHERE e.workspace=? AND e.repository=? AND e.run<>? AND {json_field(ctx.db, "objective_id", "r.document")}=?""",
            (*ctx.key, run["run_id"], run["objective_id"]),
        )
        ledgers.extend(json.loads(row[0]) for row in others)
    for ledger in ledgers:
        for attempt in ledger["attempts"]:
            cost = (attempt["usage"] or {}).get("cost_microusd")
            spent += cost or 0
            unpriced += int(cost is None)
            reserved += ledger["reservations"].get(
                attempt["work_id"] + "/" + str(attempt["generation"]), 0
            )
    remaining = None if cap is None else max(0, cap - spent - reserved)
    status = (
        "unbounded" if cap is None else ("exhausted" if remaining == 0 else "available")
    )
    if unpriced and cap is None:
        status = "unpriced"
    return {
        "limit_microusd": cap,
        "consumed_microusd": spent,
        "reserved_microusd": reserved,
        "remaining_microusd": remaining,
        "unpriced_attempts": unpriced,
        "status": status,
    }


def save(ctx, run, data, event):
    units = [u for u in data["units"] if u["spec"]["kind"] != "deliver"]
    counts = {
        s: sum(u["state"] == s for u in units)
        for s in ("queued", "running", "completed", "waiting", "failed")
    }
    if run["state"] not in TERMINAL | {"paused"}:
        if counts["failed"]:
            run["state"] = "failed"
        elif counts["completed"] == len(units):
            run["state"] = "completed"
        elif counts["running"]:
            run["state"] = "running"
        elif counts["queued"] and any(
            u["state"] == "queued" and eligible(data, u) for u in units
        ):
            run["state"] = "queued"
        else:
            run["state"] = "waiting"
    wait: dict = next((u for u in units if u["state"] == "waiting"), {})
    run["progress"] = {
        "owner": data["owner"],
        "phase": run["state"],
        "completed_units": counts["completed"],
        "running_units": counts["running"],
        "blocked_units": counts["waiting"],
        "queued_units": counts["queued"],
        "next_actor": wait.get("spec", {}).get("owner", data["owner"]),
        "next_action": wait.get("wait_reason") or run.get("reason") or run["state"],
        "budget": budget(run, data, ctx),
    }
    if run["state"] in TERMINAL:
        data.setdefault("terminal_at", ctx.now)
    if run["state"] in TERMINAL and "outcome" not in run:
        kind = {"failed": "failed", "cancelled": "cancelled"}.get(
            run["state"], "change" if run["candidate"] else "findings"
        )
        report_ids = {eid for u in units for eid in u["evidence_ids"]}
        current = run.get("verify_subject") or (
            git_material.subject(run, run["candidate"]) if run["candidate"] else None
        )
        reports = [
            e
            for e in ctx.records("evidence")
            if e["evidence_id"] in report_ids and e["subject"] == current
        ]
        cleared = {
            e["check"]["criterion_id"]
            for e in reports
            if e["check"]["verdict"] == "pass"
        }
        artifacts = list(
            dict.fromkeys(
                artifact
                for ids in data.get("unit_artifacts", {}).values()
                for artifact in ids
            )
        )
        run["outcome"] = {
            "kind": kind,
            "summary": data.get("last_summary") or run.get("reason") or run["state"],
            "artifact_ids": artifacts,
            "evidence_ids": [e["evidence_id"] for e in reports],
            "open_criterion_ids": [
                cid for cid in data["criteria"] if cid not in cleared
            ],
        }
        if data.get("findings") and run["state"] == "completed":
            findings = data["findings"]
            run["outcome"]["summary"] = findings["summary"]
            if run["mode"] == "investigate" or len(units) == 1:
                run["outcome"]["kind"] = findings["kind"]
                for field in ("fixed_revision", "affected_revision"):
                    if field in findings:
                        run["outcome"][field] = findings[field]
            if not artifacts:
                run["outcome"]["artifact_ids"] = findings["artifact_ids"]
    previous = ctx.find("run", run["run_id"])
    run["version"] += 1
    store(ctx, run["run_id"], data)
    ctx.put("run", run["run_id"], run, event=event, run_id=run["run_id"])
    for changed, kind in (
        (previous and previous["state"] != run["state"], "run.state_changed"),
        (previous and previous["progress"] != run["progress"], "run.progressed"),
        (
            previous and previous["progress"]["budget"] != run["progress"]["budget"],
            "run.usage_updated",
        ),
    ):
        if changed and event != kind:
            ctx.emit("run", run["run_id"], run["version"], kind, run["run_id"])
    return run


def eligible(data, unit):
    completed = {
        u["spec"]["unit_id"] for u in data["units"] if u["state"] == "completed"
    }
    return set(unit["spec"]["depends_on"]) <= completed


def effective_limits(ctx, profile, policy, requested):
    limits = {}
    for key, first in profile["limits"].items():
        bounds = [x for x in (first, policy["limits"][key]) if x is not None]
        cap = min(bounds) if bounds else None
        value = requested.get(key, cap)
        if cap is not None and (value is None or value > cap):
            ctx.fail("policy_denied", f"Requested {key} exceeds inherited limit")
        if key == "cost_limit_microusd" and value is None and key not in requested:
            ctx.fail(
                "policy_denied",
                "Explicit dispatch acceptance is required for unpriced work",
            )
        limits[key] = value
    return limits


def admitted_playbook(ctx, profile, lock, pins, p, intent, runtime):
    from . import playbooks

    routes = profile["playbooks"]
    proposed = p.get("playbook")
    reason = p.get("playbook_reason")
    if not proposed:
        kind = "investigation" if p["mode"] == "investigate" else "feature"
        lower = intent.lower()
        for word, shape in (
            ("fix", "bug"),
            ("bug", "bug"),
            ("performance", "performance"),
            ("refactor", "refactor"),
        ):
            if p["mode"] != "investigate" and re.search(rf"\b{word}\b", lower):
                kind = shape
                break
        proposed = routes.get(kind)
        if not proposed and len(set(routes.values())) == 1:
            proposed = next(iter(routes.values()))
        reason = f"Default routing for {kind}."
    if not proposed or proposed not in routes.values():
        ctx.fail("policy_denied", "Select an installed repository playbook")
    try:
        _, binding = playbooks.resolve(
            ctx.repository, ctx.root, lock, pins["lock_digest"], proposed, runtime
        )
        if "modes" in binding and p["mode"] not in binding["modes"]:
            ctx.fail(
                "policy_denied",
                f"{proposed} permits {', '.join(binding['modes'])} mode",
            )

    except (ValueError, OSError) as exc:
        ctx.fail("policy_denied", str(exc))
    return proposed, reason or "Caller selected this playbook."


def start(ctx, p):
    from .objectives import get_revision
    from .setup import load_inputs

    obj = get_revision(ctx, p["objective_id"], p["objective_revision"])
    ctx.cas(obj)
    if (
        p["mode"] == "implement"
        and ctx.get("objective", obj["objective_id"])["objective_revision"]
        != obj["objective_revision"]
    ):
        ctx.fail(
            "stale_subject", "Implementation requires the current objective revision"
        )
    raw = load_inputs(ctx.repository, ctx.root)
    snapshots = {k: (v.decode() if isinstance(v, bytes) else v) for k, v in raw.items()}
    profile, policy, lock = [
        json.loads(snapshots[k]) for k in ("profile", "policy", "lock")
    ]
    pins = {
        k + "_digest": "sha256:" + hashlib.sha256(v.encode()).hexdigest()
        for k, v in snapshots.items()
    }
    ceiling = p["delivery_ceiling"]
    if ceiling not in set(profile["allowed_actions"]) & set(
        policy["allowed_actions"]
    ) or any(
        ACTIONS.index(ceiling) > ACTIONS.index(v)
        for v in (obj["spec"]["delivery_ceiling"], profile["delivery_ceiling"])
    ):
        ctx.fail(
            "policy_denied",
            "Requested delivery ceiling is outside the authorized actions",
        )
    target = p["target"]
    ref = "HEAD"
    if target["kind"] == "branch":
        ref = (
            target["id"]
            if target["id"].startswith("refs/heads/")
            else "refs/heads/" + target["id"]
        )
    base = git_material.oid(ctx.repository, ref)
    runtime = p.get("runtime", profile["default_runtime"])
    if runtime not in set(profile["runtimes"]) & set(policy["runtimes"]):
        ctx.fail("policy_denied", "Runtime is unavailable under the effective policy")
    source = p.get("verify_subject")
    if source:
        origin = ctx.get("run", source["run_id"])
        original = state(ctx, origin["run_id"])["materials"].get(source["candidate"])
        if original and original.get("state") != "available":
            ctx.fail("material_unavailable", "The selected candidate was released")
        if (
            p["mode"] != "verify"
            or source["objective_id"] != obj["objective_id"]
            or source["objective_revision"] != obj["objective_revision"]
            or not original
            or original["subject"] != source
        ):
            ctx.fail(
                "stale_subject", "Verification must select a known originating subject"
            )
        base = source["base"]
    if not base:
        ctx.fail("invalid_state", "An existing Git baseline is required")
    if p.get("assert_base", base) != base or p.get("assert_pins", pins) != pins:
        ctx.fail("stale_subject", "Baseline or input pins changed")
    limits = effective_limits(ctx, profile, policy, p.get("limits", {}))
    if p.get("parent_run_id"):
        parent = ctx.get("run", p["parent_run_id"])
        if parent["state"] in ("paused", "cancelled", "failed"):
            ctx.fail("invalid_state", "Parent is not accepting child work")
        if parent["objective_id"] != obj["objective_id"] or ACTIONS.index(
            ceiling
        ) > ACTIONS.index(parent["delivery_ceiling"]):
            ctx.fail(
                "policy_denied",
                "Child must stay within its parent objective and authority",
            )
        for k, cap in parent["limits"].items():
            if cap is not None and (limits[k] is None or limits[k] > cap):
                if k in p.get("limits", {}):
                    ctx.fail("policy_denied", f"Child requested {k} above parent grant")
                limits[k] = cap
    playbook, playbook_reason = admitted_playbook(
        ctx, profile, lock, pins, p, obj["spec"]["intent"], runtime
    )
    rid = ctx.id("run")
    criteria = [c["id"] for c in obj["spec"]["criteria"]]
    spec = {
        "unit_id": "main",
        "title": obj["spec"]["intent"][:190],
        "kind": p["mode"],
        "depends_on": [],
        "criterion_ids": criteria,
        "required_capabilities": [],
    }
    units = [new_unit(spec)]
    if "units" in p:
        ctx.require("run.plan")
        units = planned_specs(ctx, p["mode"], criteria, [], p["units"])
    data = {
        "inputs": snapshots,
        "criteria": criteria,
        "units": units,
        "attempts": [],
        "leases": {},
        "reservations": {},
        "materials": {},
        "authors": {},
        "owner": p.get("owner", ctx.principal),
    }
    run = {
        "run_id": rid,
        "version": 0,
        "objective_id": obj["objective_id"],
        "objective_revision": obj["objective_revision"],
        "mode": p["mode"],
        "state": "queued",
        "base": base,
        "candidate": None,
        "target": target,
        "pins": pins,
        "delivery_ceiling": ceiling,
        "created_at": ctx.now,
        "runtime": runtime,
        "playbook": playbook,
        "playbook_reason": playbook_reason,
        "limits": limits,
    }
    for key in ("parent_run_id", "verify_subject"):
        if key in p:
            run[key] = p[key]
    try:
        git_material.git(
            ctx.repository, "update-ref", git_material.prefix(ctx, rid) + "/base", base
        )
    except subprocess.CalledProcessError:
        ctx.fail(
            "invalid_state",
            "Kiros could not retain the Git baseline. Allow this Kiros start command to write repository Git metadata, or run it from an authorized terminal.",
        )
    latest = ctx.get("objective", obj["objective_id"])
    latest["version"] += 1
    ctx.put(
        "objective",
        obj["objective_id"],
        latest,
        event="objective.dispatched",
        run_id=rid,
    )
    return save(ctx, run, data, "run.started")


def planned_specs(ctx, mode, criteria, current, specs):
    by_id = {u["unit_id"]: u for u in specs}
    if len(by_id) != len(specs):
        ctx.fail("invalid_request", "Unit IDs must be unique")
    old = {u["spec"]["unit_id"]: u for u in current}
    for uid, u in old.items():
        if u["attempts"] and u["spec"] != by_id.get(uid):
            ctx.fail("invalid_state", "An admitted unit is immutable")
    permitted = {
        "investigate": {"investigate", "review"},
        "verify": {"verify", "review"},
        "implement": {"investigate", "implement", "verify", "review"},
    }[mode]
    done: set[str] = set()
    for u in specs:
        if (
            u["kind"] not in permitted
            or not set(u["criterion_ids"]) <= set(criteria)
            or not set(u["depends_on"]) <= set(by_id)
        ):
            ctx.fail(
                "invalid_request", "Unit has an invalid kind, criterion or dependency"
            )
    while len(done) < len(specs):
        reachable = {k for k, u in by_id.items() if set(u["depends_on"]) <= done}
        if reachable <= done:
            ctx.fail(
                "invalid_request",
                "Cyclic unit dependencies: " + ", ".join(sorted(set(by_id) - done)),
            )
        done.update(reachable)
    return [
        old[k] if k in old and old[k]["spec"] == u else new_unit(u)
        for k, u in by_id.items()
    ]


def plan(ctx, run, data, p):
    data["units"] = planned_specs(
        ctx, run["mode"], data["criteria"], data["units"], p["units"]
    )
    return save(ctx, run, data, "run.planned")


def sync_children(ctx, parent, action):
    # A supervisor owns each admitted child grant. Its cancellation fences the full subtree.
    children = [
        r for r in ctx.records("run") if r.get("parent_run_id") == parent["run_id"]
    ]
    for child in children:
        if child["state"] in TERMINAL:
            continue
        data = state(ctx, child["run_id"])
        from .work import fence

        if action == "resume":
            if (
                data.pop("paused_by", None) != parent["run_id"]
                or child["state"] != "paused"
            ):
                continue
            child.update(state="queued")
            child.pop("reason", None)
        elif action == "pause":
            if child["state"] == "paused":
                continue
            fence(ctx, child, data)
            data["paused_by"] = parent["run_id"]
            child.update(state="paused", reason="Parent execution paused")
        else:
            fence(ctx, child, data)
            child.update(state="cancelled", reason="Parent execution cancelled")
            for u in data["units"]:
                if u["state"] not in ("failed", "completed"):
                    u["state"] = "cancelled"
        save(ctx, child, data, "run.state_changed")
        sync_children(ctx, child, action)


def offer_delivery(ctx, run_id, delivery_id):
    ctx.get("run", run_id)
    data = state(ctx, run_id)
    uid = "deliver-" + delivery_id
    if not any(u["spec"]["unit_id"] == uid for u in data["units"]):
        unit = new_unit(
            {
                "unit_id": uid,
                "title": "Perform reserved delivery",
                "kind": "deliver",
                "criterion_ids": [],
                "required_capabilities": [],
                "depends_on": [],
            }
        )
        data["units"].append(unit)
        store(ctx, run_id, data)


def mediated_lease(ctx, proof):
    from .work import active

    _, data, _, _ = active(ctx, proof)
    return f"{proof['work_id']}/{proof['generation']}" in data.get("mediated", [])


def validate_lease(ctx, proof, run_id=None):
    from .work import active

    return active(ctx, proof, run_id)[3]


def handle(ctx, method, p):
    from . import work

    if method.startswith(("work.", "usage.")):
        return work.handle(ctx, method, p)
    if method == "run.start":
        return start(ctx, p)
    run = ctx.get("run", p["run_id"])
    data = state(ctx, run["run_id"])
    if work.expire(ctx, run, data):
        save(ctx, run, data, "work.expired")
    if method in ("run.get", "run.progress"):
        run["progress"]["budget"] = budget(run, data, ctx)
    if method == "run.get":
        subject = p.get("inspect_subject", run.get("verify_subject"))
        material = run.get("material")
        if subject:
            if subject["run_id"] != run["run_id"] and subject != run.get(
                "verify_subject"
            ):
                ctx.fail("not_found", "Subject is outside this execution")
            material = state(ctx, subject["run_id"])["materials"].get(
                subject["candidate"]
            )
            if not material or material["subject"] != subject:
                ctx.fail("not_found", "Unknown candidate subject")
        if material:
            return {**run, "material": git_material.visible(ctx, material)}
        return run
    if method == "run.input":
        key = p["kind"]
        return {
            "kind": key,
            "media_type": "application/json",
            "digest": run["pins"][key + "_digest"],
            "data_base64": base64.b64encode(data["inputs"][key].encode()).decode(),
        }
    if method == "run.progress":
        return ctx.page(data["units"], p, summary=run["progress"])
    ctx.cas(run)
    if method == "run.plan" and run["state"] not in TERMINAL:
        return plan(ctx, run, data, p)
    if method == "run.pause" and run["state"] not in TERMINAL | {"paused"}:
        work.fence(ctx, run, data)
        run.update(state="paused", reason=p["reason"])
        sync_children(ctx, run, "pause")
    elif method == "run.cancel" and run["state"] not in TERMINAL:
        work.fence(ctx, run, data)
        run.update(state="cancelled", reason=p["reason"])
        sync_children(ctx, run, "cancel")
        for u in data["units"]:
            if u["state"] not in ("completed", "failed"):
                u["state"] = "cancelled"
    elif method == "run.resume" and run["state"] in ("paused", "waiting"):
        if run.get("parent_run_id") and ctx.get("run", run["parent_run_id"])[
            "state"
        ] in ("paused", "cancelled", "failed"):
            ctx.fail("invalid_state", "Parent is not accepting child execution")
        run.update(state="queued")
        sync_children(ctx, run, "resume")
        run.pop("reason", None)
        for u in data["units"]:
            if u["state"] == "waiting" and not u["blocking_decision_ids"]:
                u["state"] = "queued"
        work.unblock(ctx, run, data)
    elif method == "run.candidate" and run["state"] == "running":
        claimed = validate_lease(ctx, p["lease"], run["run_id"])
        if claimed["kind"] not in ("implement", "investigate") or (
            claimed["kind"] == "investigate"
            and (run["mode"] != "investigate" or p["candidate"] != run["base"])
        ):
            ctx.fail("invalid_state", "This worker cannot publish that candidate")
        material = git_material.accept(ctx, run, p["candidate"], p.get("locator"))
        data["materials"][p["candidate"]] = material
        data["authors"].setdefault(p["candidate"], ctx.principal)
        run.update(candidate=p["candidate"], material=material)
    else:
        ctx.fail(
            "invalid_state", f"{method} is unavailable while run is {run['state']}"
        )
    return save(ctx, run, data, method)

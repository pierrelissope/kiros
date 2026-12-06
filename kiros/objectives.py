"""Objective intake, revision identity and supersession of pending decisions and effects."""

import json

from .core import canonical


def get_revision(ctx, objective_id, number=None):
    current = ctx.get("objective", objective_id)
    if number is None or number == current["objective_revision"]:
        return current
    row = ctx.db.execute(
        """SELECT content FROM objective_revisions WHERE workspace_id=? AND repository_id=?
           AND objective_id=? AND revision=?""",
        (*ctx.key, objective_id, number),
    ).fetchone()
    if row is None:
        ctx.fail("not_found", "The objective revision is unavailable.")
    return dict(json.loads(row[0]), version=current["version"])


def validate_dependencies(ctx, spec, identity):
    ids = [criterion["id"] for criterion in spec["criteria"]]
    if len(set(ids)) != len(ids) or any(
        not criterion["description"].strip() for criterion in spec["criteria"]
    ):
        ctx.fail(
            "invalid_request", "Criteria need distinct IDs and nonblank descriptions."
        )
    if not spec["intent"].strip() or not spec["scope"].strip():
        ctx.fail("invalid_request", "Intent and scope must each describe the work.")
    pending = list(spec.get("depends_on", []))
    if len(pending) != len(set(pending)):
        ctx.fail("invalid_request", "Duplicate objective dependency.")
    seen = set()
    while pending:
        parent = pending.pop()
        if parent == identity:
            ctx.fail("invalid_state", "The proposed dependency introduces a cycle.")
        if parent not in seen:
            seen.add(parent)
            pending.extend(ctx.get("objective", parent)["spec"].get("depends_on", []))


def supersede(ctx, objective_id, revision):
    for kind in ("decision", "delivery"):
        # Visibility of the amendment's related effects is enforced when they are read.
        rows = ctx.db.execute(
            "SELECT resource_id,document FROM resources WHERE workspace_id=? AND repository_id=? AND kind=?",
            (*ctx.key, kind),
        ).fetchall()
        for identity, payload in rows:
            doc = json.loads(payload)
            binding = doc.get("binding", {})
            subject = binding.get("subject", {})
            if (
                subject.get("objective_id") != objective_id
                or subject.get("objective_revision") == revision
            ):
                continue
            if kind == "decision":
                if doc["state"] not in {"open", "approved"}:
                    continue
                state = "superseded"
            else:
                if doc["state"] not in {"requested", "executing"}:
                    continue
                effect = ctx.db.execute(
                    "SELECT state FROM effects WHERE workspace_id=? AND repository_id=? AND delivery_id=?",
                    (*ctx.key, identity),
                ).fetchone()
                if (
                    doc["state"] == "executing"
                    or effect
                    and effect[0] in {"issuing", "reconciling"}
                ):
                    state, effect_state = "reconciling", "reconciling"
                else:
                    state, effect_state = "cancelled", "cancelled"
                ctx.db.execute(
                    "UPDATE effects SET state=? WHERE workspace_id=? AND repository_id=? AND delivery_id=?",
                    (effect_state, *ctx.key, identity),
                )
            doc.update(state=state, version=doc["version"] + 1)
            ctx.put(kind, identity, doc, kind + "." + state, subject.get("run_id"))


def handle(ctx, method, params):
    if method == "objective.get":
        return get_revision(
            ctx, params["objective_id"], params.get("objective_revision")
        )
    if method == "objective.list":
        from .registry_views import cached_inventory_page

        cached = cached_inventory_page(ctx, params)
        if cached is not None:
            return cached
        return ctx.page(ctx.records("objective"), params)
    spec = params["spec"]
    source = spec.get("source")
    if method == "objective.amend":
        doc = ctx.get("objective", params["objective_id"])
        ctx.cas(doc)
        previous = doc["spec"].get("source")
        if (source or {}).get("system") != (previous or {}).get("system") or (
            source or {}
        ).get("event_id") != (previous or {}).get("event_id"):
            ctx.fail(
                "source_conflict",
                "An amendment must retain the intake source identity.",
            )
        identity = doc["objective_id"]
        validate_dependencies(ctx, spec, identity)
        doc.update(
            spec=spec,
            objective_revision=doc["objective_revision"] + 1,
            version=doc["version"] + 1,
        )
        supersede(ctx, identity, doc["objective_revision"])
        event = "objective.amended"
    else:
        identity = ctx.id("obj")
        validate_dependencies(ctx, spec, identity)
        if source:
            system, source_id = source["system"], source["event_id"]
            if not ctx.has("source:" + system):
                ctx.fail(
                    "forbidden", "The caller is not enrolled for this intake source."
                )
            binding = ctx.find("source_binding", system)
            if (
                binding
                and binding.get("principals") is not None
                and ctx.principal not in binding["principals"]
            ):
                ctx.fail("forbidden", "This source audience excludes the caller.")
            row = ctx.db.execute(
                """SELECT objective_id,submitted FROM objective_sources WHERE workspace_id=? AND repository_id=?
                   AND system=? AND event_id=?""",
                (*ctx.key, system, source_id),
            ).fetchone()
            if row:
                current = ctx.get("objective", row[0])
                if json.loads(row[1]) != spec:
                    ctx.fail(
                        "source_conflict",
                        "The source event already identifies different content.",
                    )
                return current
            ctx.db.execute(
                "INSERT INTO objective_sources VALUES (?,?,?,?,?,?)",
                (*ctx.key, system, source_id, identity, canonical(spec)),
            )
        doc = {
            "objective_id": identity,
            "objective_revision": 1,
            "version": 1,
            "created_at": ctx.now,
            "spec": spec,
        }
        if source and source["system"] == "kiros-improve-personal":
            ctx.restrict("objective", identity, [ctx.principal])
        event = "objective.submitted"
    ctx.db.execute(
        "INSERT INTO objective_revisions VALUES (?,?,?,?,?)",
        (*ctx.key, identity, doc["objective_revision"], canonical(doc)),
    )
    return ctx.put("objective", identity, doc, event)

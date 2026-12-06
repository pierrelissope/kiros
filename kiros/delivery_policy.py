"""Evaluate one shipment against exact evidence, protected inputs and current grants."""

import functools
import json
import re
import subprocess

from . import artifacts, decisions, evidence, providers


def matches(pattern, path):
    glob = pattern.split("/")
    parts = path.split("/")

    @functools.cache
    def walk(i, j):
        if i == len(glob):
            return j == len(parts)
        component = glob[i]
        if component == "**":
            return walk(i + 1, j) or (j < len(parts) and walk(i, j + 1))
        expr = "".join(
            ".*" if c == "*" else "." if c == "?" else re.escape(c) for c in component
        )
        return (
            j < len(parts)
            and bool(re.fullmatch(expr, parts[j], re.DOTALL))
            and walk(i + 1, j + 1)
        )

    return walk(0, 0)


def changed_paths(repo, subject):
    output = subprocess.run(
        [
            "git",
            "-C",
            str(repo),
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            "--no-renames",
            "--name-only",
            "-z",
            subject["base"],
            subject["candidate"],
            "--",
        ],
        capture_output=True,
        timeout=30,
        check=False,
    )
    if output.returncode:
        return None
    return [
        s.decode("utf-8", "surrogateescape") for s in output.stdout.split(b"\0") if s
    ]


def evaluate(ctx, binding, decision_ids, capabilities=None):
    from . import execution, setup

    subject = binding["subject"]
    action = binding["action"]
    run = ctx.get("run", subject["run_id"])
    obj = ctx.get("objective", run["objective_id"])
    pinned = execution.inputs(ctx, run["run_id"])
    profile, policy = pinned["profile"], pinned["policy"]
    caps = ctx.capabilities if capabilities is None else capabilities
    reasons = []

    def deny(code, message, **detail):
        item = dict(code=code, message=message, **detail)
        if item not in reasons:
            reasons.append(item)

    if evidence.subject_of(run) != subject:
        deny(
            "stale_subject", "The binding does not identify this run's current subject."
        )
        return {
            "eligible": False,
            "reasons": reasons,
            "required_checks": [],
            "eligible_roles": [],
            "run_version": run["version"],
            "policy_digest": run["pins"]["policy_digest"],
            "evaluated_at": ctx.now,
            "binding": binding,
        }
    if obj["objective_revision"] != run["objective_revision"] or run["state"] in (
        "cancelled",
        "failed",
        "paused",
    ):
        deny("stale_subject", "The objective, candidate or run state changed.")
    permitted_target = run["target"]
    if action == "patch" and permitted_target["kind"] != "checkout":
        permitted_target = {"kind": "checkout", "id": ctx.key[1]}
    if permitted_target != binding["target"]:
        deny(
            "scope_denied",
            "The requested destination differs from the admitted run target.",
        )
    if binding["policy_digest"] != run["pins"]["policy_digest"]:
        deny("stale_policy", "Policy digest differs from the pinned run.")
    try:
        live = setup.load_inputs(ctx.repository, ctx.root)
        if any(
            artifacts.digest(live[n]) != run["pins"][n + "_digest"]
            for n in ("profile", "policy", "lock")
        ):
            deny(
                "stale_policy",
                "Installed inputs have changed. Reverify under current policy.",
            )
    except (OSError, ValueError, KeyError):
        deny("stale_policy", "Unable to resolve the current protected inputs.")
    ranks = ["patch", "pull_request", "merge", "deploy"]
    rank = ranks.index("deploy" if action == "rollback" else action)
    if rank > ranks.index(run["delivery_ceiling"]) or rank > ranks.index(
        obj["spec"]["delivery_ceiling"]
    ):
        deny("ceiling_exceeded", "The requested action exceeds its delivery ceiling.")
    if (
        action not in profile["allowed_actions"]
        or action not in policy["allowed_actions"]
        or not ({"*", "delivery:" + action} & caps)
    ):
        deny(
            "scope_denied",
            "This action lacks a project, organization or principal grant.",
        )
    if not providers.destination_config(ctx.root, action, binding["target"], ctx.scope):
        deny(
            "provider_blocked",
            "No eligible provider is configured for this destination.",
        )
    if (
        action in ("merge", "pull_request")
        and binding["expected_target_revision"] != subject["base"]
    ):
        deny(
            "target_changed",
            "The requested target revision differs from the verified base.",
        )
    paths = changed_paths(ctx.repository, subject)
    if paths is None:
        deny("path_inventory_unavailable", "Git cannot resolve the base and candidate.")
    rules = [
        r
        for container in (profile, policy)
        for r in container["rules"].values()
        if action in r["actions"]
        and (
            not r["paths"]
            or any(matches(g, path) for g in r["paths"] for path in (paths or []))
        )
    ]
    criteria = {c["id"] for c in obj["spec"]["criteria"] if c.get("required", True)}
    check_ids = sorted({cid for r in rules for cid in r["checks"]})
    role_names = sorted({v for r in rules for v in r["roles"]})
    records = [e for e in ctx.records("evidence") if e["subject"] == subject]
    for row in ctx.db.execute(
        "SELECT document FROM resources WHERE workspace_id=? AND repository_id=? AND kind='evidence'",
        ctx.key,
    ):
        private = json.loads(row[0])
        if private["subject"] == subject and not ctx.visible(
            "evidence", private["evidence_id"], private
        ):
            deny(
                "scope_denied",
                "A restricted observation requires an authorized reviewer.",
            )
    superseded = {e["supersedes"] for e in records if "supersedes" in e}
    active = [e for e in records if e["evidence_id"] not in superseded]
    all_ids = sorted(e["evidence_id"] for e in active)
    actual = dict(binding, evidence_ids=all_ids)
    for eid in binding["evidence_ids"]:
        if eid not in all_ids:
            deny(
                "stale_subject",
                "Selected evidence is stale or belongs to another subject.",
                resource_ids=[eid],
            )
    approvals = [decisions.get(ctx, i) for i in decision_ids]
    live_dec = [
        d
        for d in approvals
        if d["state"] == "approved"
        and d.get("binding") == actual
        and (
            policy["approval_max_age_seconds"] is None
            or instant_age(ctx, d["resolved_at"]) <= policy["approval_max_age_seconds"]
        )
    ]
    obligations = []
    satisfied_criteria = set()
    author = execution.candidate_author(ctx, run["run_id"], subject["candidate"])
    # Required final outcomes may be established by any registered project check. Rules add mandatory named checks.
    checked = sorted(
        set(check_ids)
        | (
            {e["check"]["check_id"] for e in active}
            if action in ("merge", "deploy", "rollback")
            else set()
        )
    )
    for cid in checked:
        definition = profile["checks"].get(cid)
        if not definition:
            deny(
                "definition_mismatch",
                "Required check is absent from the trusted profile.",
                check_id=cid,
            )
            continue
        from .github_ci import enrolled_digest

        try:
            github_enrollment = (
                enrolled_digest(ctx, cid)
                if definition["required_producer"] == "protected_ci"
                else None
            )
        except (OSError, ValueError, TypeError, KeyError):
            deny(
                "definition_mismatch",
                "The protected CI enrollment could not be verified.",
                check_id=cid,
            )
            continue
        roots = []
        seen = set()
        success = set()
        item_reasons: list[tuple[str, str]] = []

        def problem(code, msg, current_reasons=item_reasons):
            current_reasons.append((code, msg))

        for e in [e for e in active if e["check"]["check_id"] == cid]:
            ch = e["check"]
            origin = ctx.find("evidence-origin", e["evidence_id"]) or {}
            producer = origin.get("producer", "assigned")
            if (
                definition["required_producer"] == "protected_ci"
                and origin.get("github_enrollment") != github_enrollment
            ):
                continue
            req = definition["required_producer"]
            if (
                (req == "protected_ci" and producer != "protected_ci")
                or (
                    req == "independent"
                    and producer not in ("independent", "protected_ci")
                )
                or (req != "assigned" and author == e["issuer"])
            ):
                continue
            roots.append(e)
            seen.add(ch["criterion_id"])
            if ch["definition_digest"] != evidence.definition_digest(profile, cid):
                problem(
                    "definition_mismatch", "The check definition differs from its pin."
                )
            elif (
                ch["environment"]
                != profile["capabilities"][definition["driver"]]["environment"]
            ):
                problem(
                    "environment_mismatch",
                    "The check environment differs from its registration.",
                )
            elif (
                policy["evidence_max_age_seconds"] is not None
                and instant_age(ctx, origin.get("observed_at", e["recorded_at"]))
                > policy["evidence_max_age_seconds"]
            ):
                problem("check_missing", "Evidence has aged out.")
            elif any(
                artifacts.get_artifact(ctx, a)["state"] != "ready"
                for a in ch["artifact_ids"]
            ):
                problem("artifact_unavailable", "A required artifact is unavailable.")
            elif definition.get("oracle") and (
                ch.get("coverage") != "preserved"
                or ch["baseline"]
                != ("red" if definition["oracle"].get("regression") else "green")
            ):
                problem(
                    "coverage_removed",
                    "The protected oracle did not establish its baseline and preserved coverage.",
                )
            elif ch.get("coverage") in ("removed", "regressed"):
                problem(
                    "coverage_removed", "Required coverage was removed or regressed."
                )
            elif ch["verdict"] != "pass":
                problem("check_failed", "An authoritative check did not pass.")
            else:
                success.add(ch["criterion_id"])
        if not roots:
            problem("check_missing", "An authorized current check result is missing.")
        waived = bool(
            definition["can_waive"]
            and any(
                d["purpose"] == "exception" and cid in d.get("waiver_ids", [])
                for d in live_dec
            )
        )
        state = "satisfied"
        if item_reasons and waived:
            state = "waived"
        elif item_reasons:
            state = "failed" if roots else "missing"
            if (
                roots
                and any(e["check"]["verdict"] == "pass" for e in roots)
                and any(e["check"]["verdict"] != "pass" for e in roots)
            ):
                problem("check_conflict", "Active authoritative observations disagree.")
            for code, msg in item_reasons:
                deny(code, msg, check_id=cid)
        if state == "satisfied":
            satisfied_criteria.update(success)
        obligations.append(
            {
                "check_id": cid,
                "required_producer": definition["required_producer"],
                "criterion_ids": sorted(seen),
                "can_waive": definition["can_waive"],
                "state": state,
            }
        )
    if action in ("merge", "deploy", "rollback"):
        for missing in sorted(criteria - satisfied_criteria):
            deny(
                "check_missing",
                "A required user outcome lacks passing evidence.",
                criterion_id=missing,
            )
    for r in rules:
        eligible = set()
        for d in live_dec:
            who = ctx.find("decision-origin", d["decision_id"]) or {}
            allowed = ("*" in ctx.authority(d["actor"]) and who.get("owner")) or bool(
                set(who.get("roles", []))
                & set(r["roles"])
                & {c[5:] for c in ctx.authority(d["actor"]) if c.startswith("role:")}
            )
            if (
                d["purpose"] == "delivery"
                and allowed
                and not (r["distinct_from_author"] and author == d["actor"])
            ):
                eligible.add(d["actor"])
        if len(eligible) < r["approvals"]:
            deny(
                "approval_required",
                "Additional distinct authorized approvals are required.",
            )
    return {
        "eligible": not reasons,
        "reasons": reasons,
        "required_checks": obligations,
        "eligible_roles": role_names,
        "run_version": run["version"],
        "policy_digest": run["pins"]["policy_digest"],
        "evaluated_at": ctx.now,
        "binding": actual,
    }


def instant_age(ctx, timestamp):
    return (artifacts.instant(ctx.now) - artifacts.instant(timestamp)).total_seconds()

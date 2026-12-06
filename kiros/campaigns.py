"""Coordinate repository-scoped child objectives and compare measured factory releases."""

import fcntl
import re
import statistics
from collections import Counter
from contextlib import contextmanager
from pathlib import Path

from . import operations
from .core import RPCError, validator
from .paths import atomic_write, digest, encode, read_json, state_root
from .transport import Client

ACTIONS = ("patch", "pull_request", "merge", "deploy")
IDENTITY = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,80}\Z")


def configure(commands):
    campaign = commands.add_parser(
        "campaign", help="coordinate repository-scoped objectives and rollout waves"
    )
    verbs = campaign.add_subparsers(dest="verb", required=True)
    for name in ("plan", "start"):
        verbs.add_parser(name).add_argument("manifest", type=Path)
    for name in ("status", "advance", "pause", "resume"):
        verbs.add_parser(name).add_argument("id")
    evaluation = commands.add_parser(
        "evaluation", help="measure variants and shipped outcomes"
    )
    reads = evaluation.add_subparsers(dest="verb", required=True)
    for name in ("compare", "scorecard"):
        reads.add_parser(name).add_argument("report", type=Path)


def check(condition, message):
    if not condition:
        raise ValueError(message)


def select_id(value):
    check(
        isinstance(value, str) and IDENTITY.fullmatch(value),
        "Use a stable campaign ID of 1–81 letters, digits, dots, underscores or hyphens.",
    )
    return value


def bounded(value, name, maximum=None):
    check(
        type(value) is int and value >= 0 and (maximum is None or value <= maximum),
        f"{name} must be a non-negative integer within range.",
    )
    return value


def client_for(path):
    checkout = Path(path)
    return Client(checkout, state_root(checkout))


def manifest_at(path):
    path = path.resolve()
    manifest = read_json(path)
    check(isinstance(manifest, dict), "Campaign manifest must be an object.")
    check(
        not set(manifest) - {"id", "objective", "max_active", "waves"},
        "Unknown campaign field.",
    )
    select_id(manifest.get("id"))
    spec = manifest.get("objective")
    validator("ObjectiveSpec").validate(spec)
    check(
        "source" not in spec,
        "The coordinator derives a stable source for each objective.",
    )
    manifest.setdefault("max_active", 1)
    check(
        bounded(manifest["max_active"], "max_active", 100) >= 1,
        "max_active must be positive.",
    )
    waves = manifest.get("waves")
    check(isinstance(waves, list) and waves, "A campaign needs at least one wave.")
    scopes = set()
    for wave in waves:
        check(
            isinstance(wave, dict) and not set(wave) - {"targets", "health"},
            "Invalid wave.",
        )
        targets = wave.get("targets")
        check(isinstance(targets, list) and targets, "Each wave needs a target.")
        if "health" in wave:
            health = wave["health"]
            check(
                isinstance(health, dict)
                and set(health) == {"check_id", "issuer"}
                and all(isinstance(v, str) and v for v in health.values()),
                "Health needs check_id and enrolled issuer.",
            )
        for target in targets:
            check(
                isinstance(target, dict)
                and not set(target)
                - {"checkout", "stages", "runtime", "limits", "allow_existing_fix"},
                "Unknown campaign target field.",
            )
            target["checkout"] = str((path.parent / target["checkout"]).resolve())
            client = client_for(target["checkout"])
            scope = (client.scope["workspace_id"], client.scope["repository_id"])
            check(scope not in scopes, "Each logical repository may appear only once.")
            scopes.add(scope)
            stages = target.get("stages")
            check(
                isinstance(stages, list) and stages,
                "Each target needs a nonempty list of delivery stages.",
            )
            ranks = []
            for stage in stages:
                action = stage.get("action")
                check(action in ACTIONS, "Unknown campaign delivery action.")
                ranks.append(ACTIONS.index(action))
                validator("Target").validate(stage.get("target"))
                kind = stage["target"]["kind"]
                expected = {
                    "patch": "checkout",
                    "pull_request": "branch",
                    "merge": "branch",
                    "deploy": "environment",
                }[action]
                check(kind == expected, f"{action} requires a {expected} target.")
                extras = (
                    {"release_digest", "from_deployment_id"}
                    if action == "deploy"
                    else set()
                )
                check(
                    set(stage) == {"action", "target"} | extras,
                    "Unexpected or missing stage fields.",
                )
                if action == "deploy":
                    check(
                        re.fullmatch(r"sha256:[0-9a-f]{64}", stage["release_digest"]),
                        "Deploy needs an immutable release digest.",
                    )
                    check(
                        stage["from_deployment_id"] is None
                        or isinstance(stage["from_deployment_id"], str),
                        "Invalid previous deployment.",
                    )
            check(
                ranks == sorted(set(ranks))
                and ranks[-1] <= ACTIONS.index(spec["delivery_ceiling"]),
                "Stages must advance in order within the objective ceiling.",
            )
            check(
                type(target.get("allow_existing_fix", False)) is bool,
                "Invalid existing-fix setting.",
            )
            target["scope"] = client.scope
    return manifest


@contextmanager
def lock_campaign(root, identity):
    folder = root / "campaigns"
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    name = select_id(identity)
    with (folder / (name + ".lock")).open("a+b") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield folder / (name + ".json")


def save(path, state):
    atomic_write(path, encode(state))


def ensure_objective(client, state, target, key):
    spec = dict(
        state["manifest"]["objective"], source={"system": "campaign", "event_id": key}
    )
    if target:
        spec["delivery_ceiling"] = target["stages"][-1]["action"]
    return client("objective.submit", {"spec": spec}, key)


def related(client, run, kind):
    items = operations.listing(client, {"resource": kind, "run_id": run["run_id"]})
    return [
        client(kind + ".get", {kind + "_id": item["resource_id"]}) for item in items
    ]


def observation(client, target, child, health):
    if not child.get("run_id"):
        return {"state": "queued" if not child.get("objective_id") else "ready"}
    run = client("run.get", {"run_id": child["run_id"]})
    deliveries = related(client, run, "delivery")
    evidence = related(client, run, "evidence")
    outcome = run.get("outcome", {})
    view = {
        "state": run["state"],
        "run_id": run["run_id"],
        "objective_id": run["objective_id"],
        "phase": run["progress"]["phase"],
        "next_action": run["progress"]["next_action"],
    }
    existing = (
        target.get("allow_existing_fix")
        and run["state"] == "completed"
        and outcome.get("kind") == "existing_fix"
        and not outcome["open_criterion_ids"]
        and any(
            e["evidence_id"] in outcome["evidence_ids"]
            and e["check"]["verdict"] == "pass"
            for e in evidence
        )
    )
    for stage in target["stages"]:
        matching = [
            d
            for d in deliveries
            if all(d["binding"].get(field) == value for field, value in stage.items())
            and d["binding"]["subject"]["candidate"] == run["candidate"]
        ]
        successes = [
            d for d in matching if d["state"] == "succeeded" and d.get("receipt")
        ]
        if successes:
            view.setdefault("receipts", []).append(successes[-1]["receipt"])
            continue
        if existing:
            view["existing_fix"] = outcome
            break
        occupied = [
            d
            for d in matching
            if d["state"] in {"requested", "executing", "reconciling"}
        ]
        view.update(
            state=occupied[-1]["state"] if occupied else run["state"], next_stage=stage
        )
        if occupied:
            view["delivery_id"] = occupied[-1]["delivery_id"]
        elif matching:
            ended = matching[-1]
            view.update(
                state=ended["state"],
                delivery_id=ended["delivery_id"],
                reason=ended.get(
                    "reason", "The requested delivery ended without success."
                ),
            )
        # A completed execution with an outstanding destination still needs publication.
        if view["state"] == "completed":
            view["state"] = "awaiting_delivery"
        return view
    if health:
        receipt_time = (view.get("receipts") or [{}])[-1].get("observed_at")
        eligible = [
            e
            for e in evidence
            if e["check"]["check_id"] == health["check_id"]
            and e["issuer"] == health["issuer"]
            and e["subject"]["candidate"] == run["candidate"]
            and (not receipt_time or _time(e["recorded_at"]) >= _time(receipt_time))
        ]
        retired = {e.get("supersedes") for e in eligible}
        current = [e for e in eligible if e["evidence_id"] not in retired]
        if not current or any(e["check"]["verdict"] != "pass" for e in current):
            return dict(view, state="waiting_health", required_health=health)
        view["health_evidence_ids"] = sorted(e["evidence_id"] for e in current)
    return dict(view, state="achieved")


def _time(value):
    from datetime import datetime

    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def progress_target(client, path, state, target, child, key, view):
    if not child.get("objective_id"):
        obj = ensure_objective(client, state, target, key + "/objective")
        child["objective_id"] = obj["objective_id"]
        first = target["stages"][0]
        params = {
            "objective_id": obj["objective_id"],
            "objective_revision": obj["objective_revision"],
            "mode": "implement",
            "delivery_ceiling": obj["spec"]["delivery_ceiling"],
            "target": first["target"],
        }
        for field in ("runtime", "limits"):
            if field in target:
                params[field] = target[field]
        child["start"] = {"params": params, "expected_version": obj["version"]}
        save(path, state)
    if not child.get("run_id"):
        intent = child["start"]
        run = client(
            "run.start", intent["params"], key + "/run", intent["expected_version"]
        )
        child["run_id"] = run["run_id"]
        save(path, state)
        return
    if (
        "next_stage" not in view
        or "delivery_id" in view
        or view["state"] in {"failed", "cancelled", "paused"}
    ):
        return
    run = client("run.get", {"run_id": child["run_id"]})
    if not run["candidate"]:
        return
    stage = view["next_stage"]
    subject = operations.subject(run)
    binding = {
        **stage,
        "subject": subject,
        "policy_digest": run["pins"]["policy_digest"],
        "evidence_ids": sorted(
            e["evidence_id"]
            for e in related(client, run, "evidence")
            if e["subject"] == subject
        ),
    }
    if stage["action"] in {"pull_request", "merge"}:
        binding["expected_target_revision"] = run["base"]
    decisions = related(client, run, "decision")
    params = {
        "binding": binding,
        "decision_ids": sorted(
            d["decision_id"]
            for d in decisions
            if d["state"] == "approved"
            and d.get("binding", {}).get("subject") == subject
            and d["binding"]["action"] == stage["action"]
            and d["binding"]["target"] == stage["target"]
        ),
    }
    review = client("delivery.evaluate", params)
    if not review["eligible"]:
        view.update(state="waiting_policy", reasons=review["reasons"])
        return
    params["binding"] = review["binding"]
    reservation_key = (
        key + "/delivery/" + digest(encode([params, review["run_version"]]))[7:]
    )
    delivery = client(
        "delivery.request", params, reservation_key, review["run_version"]
    )
    view.update(state=delivery["state"], delivery_id=delivery["delivery_id"])


def blocked(error):
    if isinstance(error, RPCError):
        if error.code not in {"forbidden", "not_found", "unauthenticated"}:
            return {"state": "blocked", "code": error.code, "reason": str(error)}
        return {"state": "restricted"}
    return {
        "state": "unavailable",
        "reason": "The child binding or registry is unavailable.",
    }


def campaign_view(state, path, advance):
    manifest = state["manifest"]
    views = []
    clients = {}
    in_progress = 0
    for wave_index, wave in enumerate(manifest["waves"]):
        wave_views = []
        for index, target in enumerate(wave["targets"]):
            child = state["children"][wave_index][index]
            try:
                client = client_for(target["checkout"])
                check(client.scope == target["scope"], "The checkout binding changed.")
                discovery = client("contract.describe", {})
                if "objective.read" not in discovery["capabilities"]:
                    raise RPCError("forbidden", "Objective access is required.")
                if child.get("objective_id"):
                    client("objective.get", {"objective_id": child["objective_id"]})
                view = observation(client, target, child, wave.get("health"))
                clients[wave_index, index] = client
                view.update(
                    scope=client.scope,
                    **{k: child[k] for k in ("objective_id", "run_id") if k in child},
                )
            except (RPCError, OSError, ValueError) as error:
                view = blocked(error)
            if child.get("start") and view["state"] not in {
                "achieved",
                "failed",
                "cancelled",
            }:
                in_progress += 1
            wave_views.append(view)
        views.append(wave_views)
    eligible_wave = True
    for wave_index, wave in enumerate(manifest["waves"]):
        for index, target in enumerate(wave["targets"]):
            child = state["children"][wave_index][index]
            view = views[wave_index][index]
            view["wave_held"] = not eligible_wave
            client = clients.get((wave_index, index))
            if not (
                advance and eligible_wave and client and view["state"] != "achieved"
            ):
                continue
            reserved = bool(child.get("start"))
            if not reserved and in_progress >= manifest["max_active"]:
                continue
            try:
                key = f"campaign/{manifest['id']}/{wave_index}/{index}"
                progress_target(client, path, state, target, child, key, view)
                if view["state"] in {"queued", "ready"} and child.get("run_id"):
                    view.update(observation(client, target, child, wave.get("health")))
                view.update(
                    scope=client.scope,
                    **{k: child[k] for k in ("objective_id", "run_id") if k in child},
                )
            except (RPCError, OSError, ValueError) as error:
                views[wave_index][index] = blocked(error)
            if not reserved and child.get("start"):
                in_progress += 1
        eligible_wave = eligible_wave and all(
            child["state"] == "achieved" for child in views[wave_index]
        )
    counts = dict(Counter(child["state"] for wave in views for child in wave))
    return {
        "id": manifest["id"],
        "paused": state["paused"],
        "achieved": eligible_wave,
        "counts": counts,
        "parent_objective_id": state.get("parent_objective_id"),
        "waves": views,
    }


def run(args, repo, root):
    from jsonschema import ValidationError

    try:
        return command(args, repo, root)
    except (ValidationError, TypeError, KeyError) as error:
        raise ValueError(
            f"Invalid campaign or evaluation input: {str(error).splitlines()[0]}"
        ) from error


def command(args, repo, root):
    if args.command == "evaluation":
        report = read_json(args.report)
        return compare(report) if args.verb == "compare" else scorecard(report)
    creating = args.verb in {"plan", "start"}
    manifest = manifest_at(args.manifest) if creating else None
    if manifest is not None and args.verb == "plan":
        return {
            "id": manifest["id"],
            "max_active": manifest["max_active"],
            "waves": [
                [t["scope"] for t in wave["targets"]] for wave in manifest["waves"]
            ],
        }
    with lock_campaign(
        root, manifest["id"] if manifest is not None else args.id
    ) as path:
        state = read_json(path) if path.is_file() else None
        new = state is None
        if manifest is not None:
            if state:
                check(
                    state["manifest"] == manifest,
                    "The campaign ID already belongs to a different manifest.",
                )
            else:
                state = {
                    "manifest": manifest,
                    "paused": False,
                    "children": [
                        [{} for _ in wave["targets"]] for wave in manifest["waves"]
                    ],
                }
                save(path, state)
            if "parent_objective_id" not in state:
                parent = ensure_objective(
                    client_for(repo),
                    state,
                    None,
                    "campaign/" + manifest["id"] + "/parent",
                )
                state["parent_objective_id"] = parent["objective_id"]
                save(path, state)
        if state is None:
            raise ValueError("Unknown campaign ID.")
        parent_client = client_for(repo)
        parent_client("objective.get", {"objective_id": state["parent_objective_id"]})
        incomplete = not any(state["children"][0]) or any(
            child.get("start") and not child.get("run_id")
            for child in state["children"][0]
        )
        recover_start = args.verb == "start" and (new or incomplete)
        if args.verb in {"advance", "pause", "resume"} or recover_start:
            grants = parent_client("contract.describe", {})["capabilities"]
            if "objective.write" not in grants:
                raise RPCError(
                    "forbidden",
                    "The coordinator requires authority to manage objectives.",
                )
        if args.verb in {"pause", "resume"}:
            state["paused"] = args.verb == "pause"
            save(path, state)
        return campaign_view(
            state,
            path,
            not state["paused"]
            and (args.verb in {"advance", "resume"} or recover_start),
        )


def _attempts(row):
    attempts = row.get("attempts")
    check(
        isinstance(attempts, list),
        "List all attempts, including retries and abandoned work.",
    )
    known = 0
    unknown = 0
    for attempt in attempts:
        check(
            attempt.get("outcome")
            in {"completed", "failed", "cancelled", "abandoned", "unknown"},
            "An attempt has an unknown outcome.",
        )
        cost = attempt["cost_microusd"]
        if cost is None:
            unknown += 1
        else:
            known += bounded(cost, "attempt cost")
    return known, unknown


def compare(report):
    """Paired directional sign test with a separately measured negative control."""
    from math import comb

    cases = report["cases"]
    check(
        isinstance(cases, list) and 0 < len(cases) <= 4096,
        "Provide 1 to 4096 paired cases.",
    )
    check(len({c["id"] for c in cases}) == len(cases), "Duplicate paired case ID.")
    minimum = bounded(report.get("min_pairs", 5), "min_pairs", 4096)
    check(minimum >= 1, "min_pairs must be positive.")
    threshold = bounded(
        report.get("min_improvement_percent", 0), "min_improvement_percent", 100
    )
    tolerance = bounded(
        report.get("control_tolerance_percent", 10), "control_tolerance_percent", 100
    )
    metric = report.get("metric", "wall_ms")
    check(metric in {"wall_ms", "cost_microusd"}, "Choose wall_ms or cost_microusd.")
    versions = {k: report[k] for k in ("baseline_digest", "candidate_digest")}
    check(
        all(re.fullmatch(r"sha256:[0-9a-f]{64}", v) for v in versions.values())
        and len(set(versions.values())) == 2,
        "Provide distinct immutable playbook digests.",
    )
    reasons = []
    regressions = []
    pairs: list[float] = []
    controls: list[float] = []
    totals = {
        "baseline": {"attempts": 0, "known_microusd": 0, "unpriced_attempts": 0},
        "candidate": {"attempts": 0, "known_microusd": 0, "unpriced_attempts": 0},
    }
    for case in cases:
        check(
            case["role"] in {"target", "control"} and case["task_class"],
            "Each pair needs a role and task class.",
        )
        criteria = case["criteria"]
        check(
            isinstance(criteria, list)
            and criteria
            and len(criteria) == len(set(criteria)),
            "Provide distinct required criteria.",
        )
        measurements = {}
        for variant in ("baseline", "candidate"):
            row = case[variant]
            check(
                re.fullmatch(r"sha256:[0-9a-f]{64}", row["fixture_digest"])
                and row["environment"],
                "Pin the fixture and execution environment for each observation.",
            )
            check(
                set(row["verdicts"]) == set(criteria)
                and set(row["verdicts"].values())
                <= {"pass", "fail", "inconclusive", "unavailable"},
                "Provide one observed verdict per required criterion.",
            )
            cost, unknown = _attempts(row)
            totals[variant]["attempts"] += len(row["attempts"])
            totals[variant]["known_microusd"] += cost
            totals[variant]["unpriced_attempts"] += unknown
            elapsed = bounded(row["wall_ms"], "elapsed wall time")
            measurements[variant] = (
                elapsed if metric == "wall_ms" else (None if unknown else cost)
            )
        baseline, candidate = case["baseline"], case["candidate"]
        if any(
            baseline[field] != candidate[field]
            for field in ("fixture_digest", "environment")
        ):
            reasons.append(f"{case['id']}: unmatched fixture or environment")
            continue
        for criterion in criteria:
            if (
                baseline["verdicts"][criterion] == "pass"
                and candidate["verdicts"][criterion] == "fail"
            ):
                regressions.append({"case": case["id"], "criterion": criterion})
        if any(candidate["verdicts"][c] != "pass" for c in criteria):
            reasons.append(f"{case['id']}: outstanding acceptance criterion")
            continue
        if any(baseline["verdicts"][c] != "pass" for c in criteria):
            reasons.append(
                f"{case['id']}: baseline did not meet the paired acceptance threshold"
            )
            continue
        b, c = measurements["baseline"], measurements["candidate"]
        if b is None or c is None or b == 0:
            reasons.append(f"{case['id']}: unmeasurable cost or zero reference")
            continue
        gain = 100 * (b - c) / b
        (pairs if case["role"] == "target" else controls).append(gain)
    if len(pairs) < minimum:
        reasons.append("Insufficient matched target pairs.")
    if not controls or any(abs(g) > tolerance for g in controls):
        reasons.append("Missing or drifting negative control.")
    # Equal-to-threshold observations are ties under the directional null.
    wins, losses = sum(g > threshold for g in pairs), sum(g < threshold for g in pairs)
    n = wins + losses
    probability = sum(comb(n, i) for i in range(wins, n + 1)) / 2**n if n else 1.0
    if probability > 0.05:
        reasons.append(
            "Paired directional evidence is inconclusive at the 5% threshold."
        )
    return {
        **versions,
        "decision": "reject"
        if regressions
        else ("inconclusive" if reasons else "adopt_candidate"),
        "metric": metric,
        "regressions": regressions,
        "reasons": reasons,
        "target_pairs": len(pairs),
        "control_pairs": len(controls),
        "median_target_gain_percent": statistics.median(pairs) if pairs else None,
        "one_sided_p": probability,
        "min_improvement_percent": threshold,
        "totals": totals,
    }


def scorecard(report):
    start, end = _time(report["from"]), _time(report["until"])
    observed = _time(report["observed_at"])
    weeks = report["engineer_weeks"]
    check(
        start < end <= observed and type(weeks) in {int, float} and weeks > 0,
        "Invalid window or engineer-weeks.",
    )
    followup = bounded(report["followup_days"], "follow-up days")
    rows = report["changes"]
    check(
        isinstance(rows, list) and len({r["id"] for r in rows}) == len(rows),
        "Use one row per eligible change.",
    )
    durations = []
    receipts = set()
    eligible_followup = []
    cost = unpriced = attention = unobserved_attention = attempts = 0
    task_classes: Counter = Counter()
    versions = set()
    for row in rows:
        submission = _time(row["started_at"])
        check(
            start <= submission < end,
            "Change falls outside the declared intake cohort.",
        )
        check(
            row.get("task_class") and row.get("runtime"),
            "Identify the task class and runtime.",
        )
        for field in ("policy_digest", "playbook_digest"):
            check(
                re.fullmatch(r"sha256:[0-9a-f]{64}", row[field]),
                "Input versions must be full SHA-256 digests.",
            )
        task_classes[row["task_class"]] += 1
        versions.add((row["runtime"], row["policy_digest"], row["playbook_digest"]))
        known, unknown = _attempts(row)
        attempts += len(row["attempts"])
        cost += known
        unpriced += unknown
        human = row["active_human_minutes"]
        if human is None:
            unobserved_attention += 1
        else:
            attention += bounded(human, "active human minutes")
        if row.get("accepted_at") is None:
            check(
                not row.get("delivery_receipt"),
                "An unaccepted change cannot have an accepted destination receipt.",
            )
            continue
        accepted = _time(row["accepted_at"])
        receipt = row.get("delivery_receipt")
        check(
            isinstance(receipt, str)
            and receipt
            and receipt not in receipts
            and submission <= accepted <= observed,
            "Accepted changes require distinct observed destination receipts and consistent times.",
        )
        receipts.add(receipt)
        durations.append((accepted - submission).total_seconds())
        if (observed - accepted).total_seconds() >= followup * 86400:
            eligible_followup.append(row)
    rates = {}
    for key in ("regressed", "reopened", "rolled_back"):
        values = [r.get(key) for r in eligible_followup]
        check(
            all(value is None or type(value) is bool for value in values),
            "Quality observations must be true, false or null.",
        )
        observed_values = [value for value in values if value is not None]
        rates[key] = {
            "observed": len(observed_values),
            "affected": sum(observed_values),
            "rate": sum(observed_values) / len(observed_values)
            if observed_values and None not in values
            else None,
        }
    accepted_count = len(receipts)
    return {
        "from": report["from"],
        "until": report["until"],
        "observed_at": report["observed_at"],
        "eligible_changes": len(rows),
        "accepted_changes": accepted_count,
        "accepted_receipts": sorted(receipts),
        "engineer_weeks": weeks,
        "accepted_per_engineer_week": accepted_count / weeks,
        "median_seconds_to_destination": statistics.median(durations)
        if durations
        else None,
        "attempts": attempts,
        "known_microusd": cost,
        "unpriced_attempts": unpriced,
        "all_attempt_cost_per_accepted_microusd": cost / accepted_count
        if accepted_count and not unpriced
        else None,
        "active_minutes_per_accepted": attention / accepted_count
        if accepted_count and not unobserved_attention
        else None,
        "unknown_active_minutes_rows": unobserved_attention,
        "quality": rates,
        "followup_days": followup,
        "pending_followup": accepted_count - len(eligible_followup),
        "task_classes": dict(task_classes),
        "runtime_policy_playbook": sorted(versions),
    }

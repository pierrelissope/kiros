"""Build the terminal decision view using only public, scoped read operations."""

import unicodedata

from . import operations
from .core import RPCError


def configure(commands):
    review = commands.add_parser(
        "review", help="inspect the candidate, checks, artifacts and delivery receipts"
    )
    review.add_argument("run_id")
    review.add_argument("--json", action="store_true")
    inbox = commands.add_parser(
        "inbox", help="show open decisions for the active repository"
    )
    inbox.add_argument("--json", action="store_true")
    decide = commands.add_parser(
        "decide", help="resolve one version of a decision with an explicit reason"
    )
    decide.add_argument("decision_id")
    decide.add_argument(
        "--version", required=True, type=int, help="version shown in the inbox"
    )
    decide.add_argument("--answer", required=True, choices=("approve", "reject"))
    decide.add_argument("--reason", required=True)
    decide.add_argument("--choice")
    decide.add_argument("--key")


def clean(text):
    return "".join(
        char
        for char in str(text)
        if char in "\n\t" or unicodedata.category(char)[0] != "C"
    )


def details(client, params):
    for item in operations.listing(client, params):
        kind = item["resource"]
        try:
            yield kind, client(kind + ".get", {kind + "_id": item["resource_id"]})
        except RPCError as exc:
            if exc.code not in {"forbidden", "not_found"}:
                raise


def card(client, run_id):
    run = client("run.get", {"run_id": run_id})
    objective = client(
        "objective.get",
        {
            "objective_id": run["objective_id"],
            "objective_revision": run["objective_revision"],
        },
    )
    subject = run.get("verify_subject") or (
        operations.subject(run) if run["candidate"] else None
    )
    groups = {}
    for kind in ("artifact", "evidence", "delivery", "decision"):
        owner = subject["run_id"] if kind == "evidence" and subject else run_id
        groups[kind] = [
            record
            for _, record in details(client, {"run_id": owner, "resource": kind})
            if kind != "evidence" or record["subject"] == subject
        ]
    return {"objective": objective, "run": run, **groups}


def render_card(report):
    spec = report["objective"]["spec"]
    run = report["run"]
    subject = run.get("verify_subject") or run
    lines = [
        spec["intent"],
        f"Run {run['run_id']} · {run['state']} · {run.get('playbook', '')}",
        f"Scope  {spec['scope']}",
        f"Base   {subject['base']}",
        f"Head   {subject.get('candidate') or 'pending'}",
    ]
    if run.get("playbook_reason"):
        lines.append("Route  " + run["playbook_reason"])
    if run.get("outcome"):
        lines.append(run["outcome"].get("summary", ""))
    lines.extend(["", "Acceptance"])
    for criterion in spec["criteria"]:
        checks = [
            e
            for e in report["evidence"]
            if e["check"]["criterion_id"] == criterion["id"]
        ]
        lines.append("  " + criterion["description"])
        if not checks:
            lines.append("    No visible evidence for this subject")
        for evidence in checks:
            check = evidence["check"]
            lines.extend(
                [
                    f"    {check['verdict'].upper()} · {check['check_id']} · {evidence['issuer']}",
                    "    Expected  " + check["expected"],
                    "    Observed  " + check["observed"],
                    "    Replay    " + check["replay"],
                ]
            )
    for name in ("artifact", "decision", "delivery"):
        records = report[name]
        if not records:
            continue
        lines.extend(
            [
                "",
                {
                    "artifact": "Artifacts",
                    "decision": "Decisions",
                    "delivery": "Deliveries",
                }[name],
            ]
        )
        for record in records:
            if name == "artifact":
                lines.append(
                    f"  {record['artifact_id']} · {record['label']} · {record['media_type']} · {record['state']}"
                )
            elif name == "decision":
                lines.append(
                    f"  {record['state']} · {record['question']} · {record['decision_id']} v{record['version']}"
                )
            else:
                ref = record.get("receipt", {}).get(
                    "result_ref", record.get("reason", "awaiting provider receipt")
                )
                lines.append(
                    f"  {record['state']} · {record['binding']['action']} · {ref}"
                )
    if not report["delivery"]:
        lines.extend(["", "Delivery", "  No visible delivery receipt"])
    progress = run.get("progress", {})
    if progress.get("next_action"):
        lines.extend(
            ["", f"Next  {progress.get('next_actor', '')} · {progress['next_action']}"]
        )
    return clean("\n".join(lines))


def run(args, client):
    if args.command == "decide":
        params = {
            "decision_id": args.decision_id,
            "answer": args.answer,
            "justification": args.reason,
        }
        if args.choice:
            params["choice"] = args.choice
        return client(
            "decision.resolve", params, args.key or operations.key(), args.version
        )
    if args.command == "inbox":
        records = [
            item
            for _, item in details(client, {"resource": "decision"})
            if item["state"] == "open"
        ]
        if args.json:
            return {"decisions": records}
        for item in records:
            print(
                clean(
                    f"{item['decision_id']} v{item['version']} · {item['question']} · {item['purpose']} · expires {item['expires_at']}"
                )
            )
        if not records:
            print("No open decisions")
        return None
    report = card(client, args.run_id)
    if args.json:
        return report
    print(render_card(report))
    return None

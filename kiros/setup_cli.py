"""Terminal entry points for repository installation and readiness."""

import sys
from collections import Counter
from pathlib import Path

from . import operations, setup
from .paths import read_json


def configure(commands):
    parser = commands.add_parser("setup", help="connect a Git repository to Kiros")
    verbs = parser.add_subparsers(dest="verb")
    plan = verbs.add_parser("plan", help="preview a setup plan and its apply command")
    plan.add_argument("--choices", type=Path)
    plan.add_argument(
        "--adopt",
        action="store_true",
        help="include reviewed changes to existing managed files",
    )
    apply = verbs.add_parser("apply", help="apply the reviewed plan")
    apply.add_argument("--plan", required=True, metavar="DIGEST")
    abort = verbs.add_parser("abort", help="roll back an interrupted plan")
    abort.add_argument("--plan", required=True, metavar="DIGEST")
    remove = verbs.add_parser("remove", help="remove unchanged setup files")
    remove.add_argument("--apply", action="store_true")
    doctor = commands.add_parser("doctor", help="inspect the installed factory")
    doctor.add_argument("--exercise", metavar="CHECK")
    for command in (plan, apply, abort, remove, doctor):
        command.add_argument("--json", action="store_true", help="emit JSON")


def preview(result, repo):
    if result["required_choices"]:
        print("Setup needs these choices: " + ", ".join(result["required_choices"]))
        return False

    discovery = result["discovery"]
    runtimes = ", ".join(discovery["installed_runtimes"]) or "use your own command"
    print(f"Kiros setup for {repo.name!r} ({result['binding']['state']})")
    print(f"  Agent CLIs found: {runtimes}")
    print(f"  Project commands detected: {len(discovery['commands'])} (not run)")
    for change in result["changes"]:
        before, after = change["before"], change["after"]
        if before == after:
            continue
        action = "Add" if before is None else "Remove" if after is None else "Update"
        print(f"  {action} {change['path']}")
    if result["conflicts"]:
        print("Setup is blocked by existing files: " + ", ".join(result["conflicts"]))
        print("Inspect the changes with kiros setup plan --json.")
        return False
    print("Details: kiros setup plan --json")
    return True


def applied(result):
    print(f"Kiros is connected ({result['state']}).")
    print("Next: open your coding agent in this repo and use kiros-work.")
    print("To inspect readiness: kiros doctor")


def diagnostics(result):
    records = result["capabilities"]
    counts = Counter(record["status"] for record in records)
    print(f"Kiros is connected ({result['binding']['state']}).")
    print(", ".join(f"{count} {status}" for status, count in sorted(counts.items())))
    issues = [
        record for record in records if record["status"] in {"missing", "blocked"}
    ]
    for record in issues[:5]:
        print(f"  {record['id']}: {record['next_action']}")
    print("Use kiros doctor --json for all results and check IDs.")


def run(args, repo, root):
    terminal = sys.stdout.isatty()
    if args.command == "doctor":
        if args.exercise:
            return operations.exercise(repo, root, args.exercise)
        result = setup.doctor(repo, root)
        if args.json or not terminal:
            return result
        diagnostics(result)
        return None

    if args.verb is None:
        if not (terminal and sys.stdin.isatty()):
            raise ValueError(
                "Run 'kiros setup' in a terminal to confirm the plan. "
                "For scripts, use 'kiros setup plan --json' and pass its plan ID to "
                "'kiros setup apply --plan'."
            )
        result = setup.plan(repo, root)
        if not preview(result, repo):
            raise ValueError("Setup was not applied.")
        try:
            answer = input("Apply this plan? [y/N] ")
        except EOFError:
            answer = ""
        if answer.strip().lower() not in {"y", "yes"}:
            print("Setup cancelled. Repository unchanged.")
            return None
        applied(setup.apply(repo, root, result["plan"]))
        return None

    if args.verb == "plan":
        choices = read_json(args.choices) if args.choices else {}
        result = setup.plan(repo, root, choices, args.adopt)
        if args.json or not terminal:
            return result
        if preview(result, repo):
            print(f"To apply: kiros setup apply --plan {result['plan']}")
        return None
    if args.verb == "apply":
        result = setup.apply(repo, root, args.plan)
        if args.json or not terminal:
            return result
        applied(result)
        return None
    if args.verb == "abort":
        return setup.abort(repo, root, args.plan)
    return setup.remove(repo, root, args.apply)

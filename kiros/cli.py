"""Kiros command-line entry point."""

import argparse
import json
import sys
import time
from pathlib import Path

from . import __version__, adapters, campaigns, intake, operations, pool, review, setup
from .core import RPCError, protocol
from .paths import read_json, repository, state_root, wire_json
from .transport import Client


def output(value):
    print(json.dumps(value, ensure_ascii=False, sort_keys=True))


def arguments():
    parser = argparse.ArgumentParser(
        prog="kiros", description="Ship a verified change from any coding terminal."
    )
    parser.add_argument("--version", action="version", version=__version__)
    commands = parser.add_subparsers(dest="command", required=True)

    adapters.configure(commands)
    campaigns.configure(commands)
    review.configure(commands)
    pool.configure(commands)
    intake.configure(commands)

    def group(name, help):
        return commands.add_parser(name, help=help).add_subparsers(
            dest="verb", required=True
        )

    def json_flag(p):
        p.add_argument("--json", action="store_true", help="emit JSON (default)")
        return p

    json_flag(
        commands.add_parser("version", help="show release and supported interfaces")
    )
    installer = group("setup", "plan or apply repository integration")
    plan = json_flag(installer.add_parser("plan"))
    plan.add_argument("--choices", type=Path)
    plan.add_argument(
        "--adopt",
        action="store_true",
        help="include reviewed changes to existing managed files",
    )
    apply = json_flag(installer.add_parser("apply"))
    apply.add_argument("--plan", required=True)
    abort = json_flag(installer.add_parser("abort"))
    abort.add_argument("--plan", required=True)
    remove = json_flag(installer.add_parser("remove"))
    remove.add_argument("--apply", action="store_true")
    doctor = json_flag(
        commands.add_parser("doctor", help="inspect the installed factory")
    )
    doctor.add_argument("--exercise", metavar="CHECK")
    skills = commands.add_parser(
        "skill", help="export a release skill into an agent discovery directory"
    )
    skills.add_argument("name", choices=("kiros-setup", "kiros-work"))
    skills.add_argument("--output", type=Path, required=True)
    env = commands.add_parser(
        "environment", help="read the current controlled-environment release"
    )
    env.add_argument("target")
    env.add_argument("--output", type=Path, required=True)
    commands.add_parser("rpc", help="read one v2 JSON request from stdin")
    svc = commands.add_parser(
        "serve", help="serve repositories from a protected host configuration"
    )
    svc.add_argument("--config", type=Path, required=True)
    svc.add_argument("--listen", default="127.0.0.1")
    svc.add_argument("--port", type=int, default=8765)
    submit = commands.add_parser(
        "submit", help="record an objective and its acceptance criteria"
    )
    submit.add_argument("intent")
    submit.add_argument("--scope", required=True)
    submit.add_argument("--accept", action="append", required=True)
    submit.add_argument("--preserve", action="append", default=[])
    submit.add_argument("--ceiling", choices=setup.ACTIONS, default="patch")
    submit.add_argument("--key")
    routes = commands.add_parser(
        "playbooks", help="list installed routes for a runtime"
    )
    routes.add_argument("--runtime")
    start = commands.add_parser("start", help="dispatch an accepted objective")
    start.add_argument("objective_id")
    start.add_argument(
        "--mode", choices=("implement", "investigate"), default="implement"
    )
    start.add_argument("--verify", metavar="ORIGIN_RUN")
    start.add_argument("--runtime")
    start.add_argument(
        "--units", type=Path, help="admit a JSON list of dependent work units"
    )
    start.add_argument("--playbook", help="select an installed playbook ID")
    start.add_argument("--playbook-reason", help="record why this playbook fits")
    dest = start.add_mutually_exclusive_group()
    dest.add_argument("--target", metavar="BRANCH")
    dest.add_argument(
        "--environment", help="pin a deployment environment as the destination"
    )
    start.add_argument(
        "--allow-unpriced",
        action="store_true",
        help="allow an unmetered worker within the wall-time limit",
    )
    start.add_argument("--key")
    worker = group("worker", "claim and execute isolated work")
    for verb in ("once", "loop", "start", "status", "stop"):
        command = worker.add_parser(verb)
        command.add_argument("--runtime", required=True)
        command.add_argument("--mediated", action="store_true")
        command.add_argument(
            "--kind",
            action="append",
            choices=("investigate", "implement", "verify", "review"),
        )
        command.add_argument("--interval", type=float, default=3)
        command.add_argument(
            "argv",
            nargs=argparse.REMAINDER,
            help="trusted executable and arguments after --",
        )
    patch = commands.add_parser("patch", help="evaluate and ship an immutable patch")
    patch.add_argument("run_id")
    patch.add_argument("--preview", action="store_true")
    patch.add_argument("--decision", action="append", default=[])
    patch.add_argument("--output", type=Path)
    patch.add_argument("--key")
    patch.add_argument(
        "--timeout",
        type=float,
        default=60,
        help="seconds to wait for hosted patch output",
    )
    ship = commands.add_parser(
        "ship", help="preview or request delivery to the admitted destination"
    )
    ship.add_argument("run_id")
    ship.add_argument("action", choices=("pull_request", "merge", "deploy", "rollback"))
    ship.add_argument("--decision", action="append", default=[])
    ship.add_argument("--preview", action="store_true")
    ship.add_argument(
        "--release-digest", help="SHA-256 of the verified release artifact"
    )
    ship.add_argument(
        "--from-deployment", help="current deployment ID of the target environment"
    )
    ship.add_argument("--key", help="operation key for retries")
    ci = group("github-ci", "prepare and import protected workflow observations")
    for verb in ("prepare", "import"):
        sub = ci.add_parser(verb)
        for option in ("run", "check", "criterion"):
            sub.add_argument("--" + option, required=True)
        if verb == "import":
            sub.add_argument("--github-run", type=int, required=True)
    admin = group("registry", "export, import or reconnect private registry state")
    for verb in (
        "info",
        "export",
        "restore",
        "import-objectives",
        "history",
        "resume",
        "maintain",
        "link",
    ):
        p = admin.add_parser(verb)
        if verb in ("export", "restore", "import-objectives", "link"):
            p.add_argument("path", type=Path)
        if verb in ("restore", "import-objectives", "link"):
            p.add_argument("--apply", action="store_true")
        if verb in {"import-objectives", "history"}:
            p.add_argument("--source", required=True)
            p.add_argument("--objective", required=True)
    for noun in sorted({m.split(".")[0] for m in protocol()["x-methods"]}):
        section = group(noun, "call " + noun + " operations")
        for method in sorted(
            m for m in protocol()["x-methods"] if m.startswith(noun + ".")
        ):
            p = json_flag(section.add_parser(method.split(".")[1]))
            p.add_argument(
                "--params", default="{}", help="JSON object, @file, or - for stdin"
            )
            p.add_argument("--key", help="operation key for retries")
            p.add_argument(
                "--version", type=int, help="optimistic concurrency precondition"
            )
        if noun == "delivery":
            p = section.add_parser(
                "dispatch", help="process an existing local reservation"
            )
            p.add_argument("id")
        if noun == "artifact":
            p = section.add_parser("download")
            p.add_argument("id")
            p.add_argument("--output", type=Path, required=True)
    return parser


def run(args):
    command = args.command
    if command == "version":
        return {
            "version": __version__,
            "protocol": 2,
            "profile": 2,
            "adapters": ["command", "codex", "claude"],
        }
    if command == "pool":
        return pool.run(args)
    if command == "serve":
        from .host import Service

        service = Service(args.config)
        with service.serve(args.listen, args.port) as httpd:
            service.run(httpd)
        return
    if command == "skill":
        from .paths import DATA

        source = DATA / "skills" / args.name / "SKILL.md"
        args.output.parent.mkdir(parents=True, exist_ok=True)
        write_output(args.output, source.read_bytes())
        return {"skill": args.name, "path": str(args.output)}
    repo = repository()
    root = state_root(repo)
    if command in {"intake", "improve"}:
        return intake.run(args, repo, root)
    if command in {"campaign", "evaluation"}:
        return campaigns.run(args, repo, root)
    if command == "adapter":
        return adapters.run(args, repo, root)
    if command == "setup":
        if args.verb == "plan":
            return setup.plan(
                repo, root, read_json(args.choices) if args.choices else {}, args.adopt
            )
        if args.verb == "apply":
            return setup.apply(repo, root, args.plan)
        if args.verb == "abort":
            return setup.abort(repo, root, args.plan)
        return setup.remove(repo, root, args.apply)
    if command == "doctor":
        return (
            operations.exercise(repo, root, args.exercise)
            if args.exercise
            else setup.doctor(repo, root)
        )
    if command == "playbooks":
        from .playbooks import catalog

        return catalog(repo, root, args.runtime)
    if command == "github-ci":
        from . import github_ci
        from .administration import local_registry

        registry = local_registry(repo, root)
        if args.verb == "prepare":
            return github_ci.challenge(registry, args.run, args.check, args.criterion)
        return github_ci.import_run(
            registry, args.run, args.check, args.criterion, args.github_run
        )
    if command == "registry":
        from . import administration

        return administration.handle(repo, root, args)
    client = Client(repo, root)
    if command == "material":
        return pool.material(args, client)
    if command in {"review", "inbox", "decide"}:
        return review.run(args, client)
    if command == "environment":
        from .providers import read_environment

        if client.registry is None:
            raise ValueError("Read controlled-release bytes on the authoritative host")
        try:
            deployment, checksum, data = read_environment(
                root, client.scope, args.target
            )
        except LookupError as exc:
            raise ValueError(str(exc)) from exc
        write_output(args.output, data)
        return {
            "target": args.target,
            "deployment_id": deployment,
            "digest": checksum,
            "path": str(args.output),
        }
    if command == "rpc":
        from .host import failure

        body = sys.stdin.buffer.read(2**21 + 1)
        if len(body) > 2**21:
            return failure("too_large", "Payload exceeds the transfer limit")
        try:
            request = wire_json(body)
        except (ValueError, UnicodeError):
            return failure("invalid_request", "Expected one UTF-8 JSON object")
        return client.send(request)
    if command == "submit":
        spec = {
            "intent": args.intent,
            "scope": args.scope,
            "preserve": args.preserve,
            "delivery_ceiling": args.ceiling,
            "criteria": [
                {
                    "id": text.partition("=")[0] if "=" in text else f"accept-{n}",
                    "description": text.partition("=")[2] if "=" in text else text,
                    "required": True,
                }
                for n, text in enumerate(args.accept, 1)
            ],
        }
        return client("objective.submit", {"spec": spec}, args.key or operations.key())
    if command == "start":
        return operations.start(
            client,
            root,
            args.objective_id,
            args.mode,
            {"kind": "environment", "id": args.environment}
            if args.environment
            else args.target,
            args.runtime,
            args.verify,
            args.key,
            args.allow_unpriced,
            playbook=args.playbook,
            playbook_reason=args.playbook_reason,
            units=read_json(args.units) if args.units else None,
        )
    if command == "worker":
        from .worker import run_once

        argv = args.argv[1:] if args.argv[:1] == ["--"] else args.argv
        from . import supervisor

        if args.verb in {"start", "stop", "status"}:
            return supervisor.manage(repo, root, args)
        if args.verb == "loop":
            return supervisor.loop(client, repo, root, args, argv)
        return run_once(
            client,
            repo,
            args.runtime,
            argv or None,
            kinds=args.kind,
            mediated=args.mediated,
        )
    if command in {"ship", "patch"}:
        result = operations.ship(
            client,
            args.run_id,
            args.decision,
            args.key,
            args.preview,
            action=getattr(args, "action", "patch"),
            release_digest=getattr(args, "release_digest", None),
            from_deployment=getattr(args, "from_deployment", None),
        )
        if result.get("delivery_id") and client.registry:
            result = operations.dispatch(client.registry, result["delivery_id"])
        if command == "ship":
            return result
        if args.output and result.get("delivery_id") and not client.registry:
            deadline = time.monotonic() + args.timeout
            while (
                result["state"] in {"requested", "executing", "reconciling"}
                and time.monotonic() < deadline
            ):
                time.sleep(0.25)
                result = client("delivery.get", {"delivery_id": result["delivery_id"]})
            if result["state"] != "succeeded":
                raise ValueError(
                    f"Delivery {result['delivery_id']} is {result['state']}. Re-read its receipt before downloading"
                )
        if args.output and result.get("receipt", {}).get("patch_artifact_id"):
            data = client.download(result["receipt"]["patch_artifact_id"])
            write_output(args.output, data)
        return result
    if command == "delivery" and args.verb == "dispatch":
        if not client.registry:
            raise ValueError("Hosted effects are dispatched by the enrolled service")
        return operations.dispatch(client.registry, args.id)
    if command == "artifact" and args.verb == "download":
        data = client.download(args.id)
        write_output(args.output, data)
        return {"artifact_id": args.id, "path": str(args.output), "bytes": len(data)}
    method = command + "." + args.verb
    params = (
        read_json(Path(args.params[1:]))
        if args.params.startswith("@")
        else json.load(sys.stdin)
        if args.params == "-"
        else json.loads(args.params)
    )
    key = args.key or (
        operations.key() if protocol()["x-methods"][method]["write"] else None
    )
    return client(method, params, key, args.version)


def write_output(path, data):
    if path.exists() and path.read_bytes() == data:
        return
    with path.open("xb") as file:
        file.write(data)


def main():
    args = arguments().parse_args()
    try:
        result = run(args)
        if result is not None:
            output(result)
        if isinstance(result, dict) and (
            "error" in result
            or result.get("eligible") is False
            or result.get("status") in {"failed", "blocked"}
            or (
                args.command in {"ship", "patch"}
                and result.get("state") in {"cancelled", "failed"}
            )
        ):
            return 1
        return 0
    except RPCError as exc:
        output({"error": {"code": exc.code, "message": str(exc), **exc.details}})
        return 1
    except (ValueError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main())

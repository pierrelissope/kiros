#!/usr/bin/env python3
"""Exercise Kiros v2 objective intake through an independently supplied CLI."""

import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
import uuid

from jsonschema import Draft202012Validator, FormatChecker, ValidationError


def require(condition, message):
    if not condition:
        raise ValueError(message)


def probe(cli, scope, namespace, source_system, timeout):
    schema = json.loads(Path(__file__).with_name("protocol.schema.json").read_text())
    validator = Draft202012Validator(schema, format_checker=FormatChecker())

    def call(method, params, key=None, version=None, error=None):
        request = {"version": 2, "scope": scope, "method": method, "params": params}
        if key is not None:
            request["idempotency_key"] = f"{namespace}/{key}"
        if version is not None:
            request["expected_version"] = version

        # A lost response can conceal a committed write. Retry the original command once.
        for attempt in range(2):
            request["request_id"] = str(uuid.uuid4())
            validator.validate(request)
            try:
                process = subprocess.run(
                    [cli, "rpc"],
                    input=(json.dumps(request) + "\n").encode("utf-8"),
                    capture_output=True,
                    timeout=timeout,
                )
            except subprocess.TimeoutExpired:
                if attempt:
                    raise ValueError(f"{method} timed out twice. Last key: {request.get('idempotency_key')}")
                continue
            if process.returncode == 2 and not attempt:
                continue
            break

        require(process.returncode in (0, 1),
                f"{method} exited {process.returncode}. Last key: {request.get('idempotency_key')}")
        require(process.stdout.endswith(b"\n"), f"{method} did not terminate its response with a newline")
        response = json.loads(process.stdout.decode("utf-8"))
        validator.validate(response)
        require(response.get("request_id") == request["request_id"] and response.get("method") == method,
                f"{method} returned a response for another request")
        failure = response.get("error", {}).get("code")
        require(process.returncode == (1 if error else 0) and failure == error,
                f"{method} expected {error or 'success'}, received exit {process.returncode}, {failure}")
        if error is None:
            require("result" in response, f"{method} returned no result")
            return response["result"]

    discovery = call("contract.describe", {})
    methods = {"contract.describe", "objective.submit", "objective.get", "objective.amend"}
    grants = {schema["x-methods"][method]["capability"] for method in methods}
    require(methods <= set(discovery["methods"]), "Missing advertised objective intake method")
    require(grants <= set(discovery["capabilities"]), "The active principal lacks an intake grant")

    spec = {
        "intent": f"Record the disposable intake probe {namespace}.",
        "scope": "Objective registry only.",
        "criteria": [{"id": "visible", "description": "The original specification can be retrieved.", "required": True}],
        "preserve": [], "excluded": [], "depends_on": [], "delivery_ceiling": "patch",
    }
    if source_system:
        spec["source"] = {"system": source_system, "event_id": namespace}
    changed = {**spec, "intent": f"Amend the disposable intake probe {namespace}."}
    initial = call("objective.submit", {"spec": spec}, key="submit")
    require(all(initial["spec"].get(k) == v for k, v in spec.items()), "Submission changed the supplied spec")
    objective = {"objective_id": initial["objective_id"]}
    print(f"Created or recovered objective {initial['objective_id']}", flush=True)

    def verify_receipt(params, original, key, version=None):
        method = "objective.amend" if version is not None else "objective.submit"
        replay = call(method, params, key=key, version=version)
        require(replay == original, f"{method} replay did not return its original receipt")

    verify_receipt({"spec": spec}, initial, "submit")
    if source_system:
        duplicate = call("objective.submit", {"spec": spec}, key="source-redelivery")
        require(duplicate["objective_id"] == initial["objective_id"] and
                duplicate["objective_revision"] == initial["objective_revision"],
                "Source redelivery produced another objective or revision")
    call("objective.submit", {"spec": changed}, key="submit", error="key_reused")

    def amend(new_spec, previous, key):
        result = call("objective.amend", {**objective, "spec": new_spec}, key=key, version=previous["version"])
        require(result["objective_id"] == initial["objective_id"], "Amend changed the objective ID")
        require(result["version"] > previous["version"] and
                result["objective_revision"] > previous["objective_revision"], "Amend did not advance both versions")
        require(all(result["spec"].get(k) == v for k, v in new_spec.items()), "Amend changed the supplied spec")
        return result

    def inspect(revision, current, latest=False):
        params = dict(objective)
        if not latest:
            params["objective_revision"] = revision["objective_revision"]
        actual = call("objective.get", params)
        revision_number = revision["objective_revision"]
        require(actual["objective_id"] == initial["objective_id"], "Read returned a different objective")
        require(actual["objective_revision"] == revision_number and actual["spec"] == revision["spec"],
                f"Read returned the wrong immutable specification for revision {revision_number}")
        require(actual["version"] == current["version"],
                f"Read of revision {revision_number} returned aggregate version {actual['version']}, "
                f"expected current version {current['version']}")

    updated = amend(changed, initial, "amend")
    call("objective.amend", {**objective, "spec": spec}, key="stale", version=initial["version"],
         error="version_conflict")
    inspect(updated, updated, latest=True)
    inspect(initial, updated)
    verify_receipt({"spec": spec}, initial, "submit")

    restored = amend(initial["spec"], updated, "restore")
    inspect(restored, restored, latest=True)
    inspect(initial, restored)
    inspect(updated, restored)
    verify_receipt({**objective, "spec": changed}, updated, "amend", version=initial["version"])
    print(f"PASS · {initial['objective_id']} · revisions " +
          ", ".join(str(item["objective_revision"]) for item in (initial, updated, restored)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cli", default="kiros", help="Kiros executable (default: kiros on PATH)")
    parser.add_argument("--workspace", required=True, help="Disposable workspace ID")
    parser.add_argument("--repository", required=True, help="Disposable repository ID in that workspace")
    parser.add_argument("--namespace", default=f"probe-{uuid.uuid4().hex}",
                        help="Unique trial namespace for write keys (default: random)")
    parser.add_argument("--source-system", help="Also test source redelivery using this registered source binding")
    parser.add_argument("--timeout", type=int, default=30, help="Seconds per CLI invocation (default: 30)")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}", args.namespace):
        parser.error("--namespace requires 1–200 letters, digits, dots, underscores or hyphens; start with a letter or digit")
    if args.timeout < 1:
        parser.error("--timeout must be positive")
    scope = {"workspace_id": args.workspace, "repository_id": args.repository}
    print(f"Testing {args.workspace}/{args.repository} under namespace {args.namespace}", flush=True)
    try:
        probe(args.cli, scope, args.namespace, args.source_system, args.timeout)
    except ValidationError as exc:
        sys.exit(f"FAIL · wire schema at {exc.json_path}: {exc.message}")
    except (OSError, ValueError) as exc:
        sys.exit(f"FAIL · {exc}")


if __name__ == "__main__":
    main()

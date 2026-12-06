#!/usr/bin/env python3
"""Check the published Kiros v2 wire examples against the public schema."""

import base64
import hashlib
import json
import subprocess
from pathlib import Path
import sys

from jsonschema import Draft202012Validator, FormatChecker


def load(name):
    return json.loads((Path(__file__).parent / name).read_text())


def content(data_base64):
    data = base64.b64decode(data_base64, validate=True)
    return "sha256:" + hashlib.sha256(data).hexdigest(), len(data)


def check_examples(calls):
    runs = {
        pair["response"]["result"]["run_id"]: pair["response"]["result"]
        for pair in calls.values()
        if pair["request"]["method"] == "run.get"
    }
    for name, pair in calls.items():
        method = pair["request"]["method"]
        params = pair["request"]["params"]
        result = pair["response"]["result"]
        if method == "artifact.put":
            digest_size = content(params["data_base64"])
            if digest_size != (params["sha256"], params["bytes"]) or digest_size != (result["sha256"], result["bytes"]):
                raise ValueError(f"{name}: artifact byte evidence mismatch")
        if method == "run.input":
            digest, _ = content(result["data_base64"])
            pin = runs[params["run_id"]]["pins"][params["kind"] + "_digest"]
            if (result["kind"], result["digest"], pin) != (params["kind"], digest, digest):
                raise ValueError(f"{name}: returned bytes do not match selected input pin")
        if method == "delivery.get" and result["state"] == "succeeded":
            receipt = result["receipt"]
            if (receipt["effect_key"], receipt["action"]) != (result["delivery_id"], result["binding"]["action"]):
                raise ValueError(f"{name}: receipt belongs to a different delivery or action")
            for field in ("provider_receipt", "result_ref"):
                if field in result and result[field] != receipt[field]:
                    raise ValueError(f"{name}: receipt projection differs on {field}")
        if method == "delivery.evaluate" and result["eligible"] == bool(result["reasons"]):
            raise ValueError(f"{name}: eligibility does not agree with the reported reasons")
        for projection in (result.get("progress"), result.get("summary")):
            if isinstance(projection, dict) and "budget" in projection:
                budget = projection["budget"]
                cap = budget["limit_microusd"]
                remaining = None if cap is None else max(0, cap - budget["consumed_microusd"] - budget["reserved_microusd"])
                if budget["remaining_microusd"] != remaining:
                    raise ValueError(f"{name}: inconsistent remaining budget")


def main():
    schema = load("protocol.schema.json")
    examples = load("protocol-examples.json")
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    methods = schema["x-methods"]
    seen = set()
    for name, pair in examples["calls"].items():
        request, response = pair["request"], pair["response"]
        validator.validate(request)
        validator.validate(response)
        method = request["method"]
        if (response["request_id"], response["method"]) != (request["request_id"], method):
            raise ValueError(f"{name}: response correlation mismatch")
        seen.add(method)
    check_examples(examples["calls"])
    if seen != set(methods):
        raise ValueError(f"Methods without examples: {sorted(set(methods) - seen)}")
    for name, message in examples["invalid_wire"].items():
        if validator.is_valid(message):
            raise ValueError(f"{name}: expected rejection")
    for response in examples["errors"]:
        validator.validate(response)
        if response["error"]["code"] not in methods[response["method"]]["error_codes"]:
            raise ValueError(f'{response["method"]}: error outside catalog')
    subprocess.run([sys.executable, str(Path(__file__).with_name("protocol-recovery-check.py"))], check=True)
    print(
        f'{len(methods)} methods, {len(examples["calls"])} request/response pairs, '
        f'{len(examples["invalid_wire"])} rejected inputs, '
        f'{len(examples["errors"])} typed errors.'
    )


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        sys.exit(str(error))

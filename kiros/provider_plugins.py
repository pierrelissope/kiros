"""Run an enrolled delivery executable with a bounded JSON exchange."""

import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path

REQUIRED_ABILITIES = {"reserve", "compare", "correlate", "lookup"}


def registrations(root, scope, action, target):
    found = {}
    for path in sorted((Path(root) / "adapters").glob("*.json")):
        registration = json.loads(path.read_bytes())
        if registration.get("role") != "delivery" or registration.get("scope") != scope:
            continue
        if action not in registration.get(
            "actions", []
        ) or target not in registration.get("targets", []):
            continue
        if not REQUIRED_ABILITIES.issubset(registration.get("host_capabilities", [])):
            continue
        if registration.get("id") != path.stem or registration["id"] in (
            "github",
            "git-patch",
            "controlled",
        ):
            continue
        found[path.stem] = {"id": path.stem, "registration": registration}
    return found


def invoke(reg, plan, operation):
    executable = Path(reg["argv"][0])
    if (
        not executable.is_absolute()
        or not executable.is_file()
        or "sha256:" + hashlib.sha256(executable.read_bytes()).hexdigest()
        != reg["executable_sha256"]
    ):
        raise ValueError("The provider executable differs from its enrolled version.")
    delivery = plan["delivery"]
    request = {
        "version": 2,
        "operation": operation,
        "scope": plan["scope"],
        "effect_key": delivery["delivery_id"],
        "binding": delivery["binding"],
    }
    env = {
        k: os.environ[k]
        for k in ("PATH", "LANG", "TMPDIR", "SYSTEMROOT")
        if k in os.environ
    }
    env["KIROS_PROVIDER_IDENTITY_REF"] = reg["provider_identity_ref"]
    with (
        tempfile.TemporaryDirectory() as working_dir,
        tempfile.TemporaryFile() as output,
    ):
        result = subprocess.run(
            reg["argv"],
            input=json.dumps(request).encode(),
            cwd=working_dir,
            env=env,
            stdout=output,
            stderr=subprocess.DEVNULL,
            timeout=60,
            check=False,
        )
        if result.returncode or output.tell() > 262144:
            raise ValueError("The provider did not return a bounded observation.")
        output.seek(0)
        response = json.load(output)
    if (
        not isinstance(response, dict)
        or response.get("binding") != request["binding"]
        or response.get("effect_key") != request["effect_key"]
    ):
        raise ValueError(
            "Observation did not identify the reserved effect and binding."
        )
    state = response.get("state")
    if state in ("reconciling", "failed"):
        reason = response.get("reason")
        if not isinstance(reason, str) or not 1 <= len(reason) <= 4096:
            raise ValueError("Invalid provider reason.")
        return {"state": state, "reason": reason}
    if state != "succeeded":
        raise ValueError("Unrecognized provider observation.")
    receipt = response.get("receipt", {})
    from .core import validator

    if (
        not validator("Receipt").is_valid(receipt)
        or receipt["provider"] != reg["provider"]
        or receipt["effect_key"] != request["effect_key"]
        or receipt["action"] != request["binding"]["action"]
    ):
        raise ValueError("Provider returned an invalid receipt.")
    if (
        receipt["action"] == "pull_request"
        and receipt["observed_revision"] != request["binding"]["subject"]["candidate"]
    ):
        raise ValueError("The provider reported a different candidate.")
    if (
        receipt["action"] in ("deploy", "rollback")
        and receipt["release_digest"] != request["binding"]["release_digest"]
    ):
        raise ValueError("The provider reported a different release.")
    return {"state": "succeeded", "receipt": receipt}


def perform(reg, plan):
    if not plan["lookup_only"]:
        outcome = invoke(reg, plan, "send")
        if outcome["state"] != "succeeded":
            return outcome
    observed = invoke(reg, plan, "lookup")
    if not plan["lookup_only"] and observed["state"] == "succeeded":
        a, b = outcome["receipt"], observed["receipt"]
        if {k: v for k, v in a.items() if k != "observed_at"} != {
            k: v for k, v in b.items() if k != "observed_at"
        }:
            raise ValueError(
                "Independent provider lookup identified a different effect."
            )
    return observed

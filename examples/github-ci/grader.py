"""Trusted black-box grader for the report CLI fixture. Run in a separate verifier repo."""

import base64
import json
import os
import re
import resource
import subprocess
import tempfile
import uuid
from pathlib import Path


def checked(args, cwd=None):
    return subprocess.run(
        args, cwd=cwd, check=True, capture_output=True, timeout=60
    ).stdout


def extract(store, repository, revision, dest):
    if not re.fullmatch(r"[0-9a-f]{40}(?:[0-9a-f]{24})?", revision):
        raise ValueError("Expected a full Git object ID.")
    checked(
        [
            "git",
            "-C",
            str(store),
            "fetch",
            "--no-tags",
            "--depth=1",
            repository,
            revision,
        ]
    )
    actual = (
        checked(["git", "-C", str(store), "rev-parse", "FETCH_HEAD^{commit}"])
        .decode()
        .strip()
    )
    if actual != revision:
        raise ValueError("Incorrect source commit.")
    row = (
        checked(["git", "-C", str(store), "ls-tree", actual, "--", "report.py"])
        .decode()
        .split()
    )
    if (
        len(row) != 4
        or row[0] not in ("100644", "100755")
        or row[1] != "blob"
        or row[3] != "report.py"
    ):
        raise ValueError("Expected a regular tracked CLI file.")
    size = int(checked(["git", "-C", str(store), "cat-file", "-s", row[2]]))
    if size > 65536:
        raise ValueError("CLI source exceeds this verifier fixture size.")
    dest.write_bytes(checked(["git", "-C", str(store), "cat-file", "blob", row[2]]))
    dest.chmod(0o444)
    return actual


def output_limit():
    # The Docker client writes candidate stdout and stderr only into bounded scratch files.
    resource.setrlimit(resource.RLIMIT_FSIZE, (65536, 65536))


def observe(source, image, flags):
    name = "kiros-grade-" + uuid.uuid4().hex
    argv = [
        "docker",
        "run",
        "--rm",
        "--name",
        name,
        "--network=none",
        "--read-only",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--pids-limit=32",
        "--memory=128m",
        "--cpus=1",
        "--user=65534:65534",
        "--workdir=/tmp",
        "--mount",
        f"type=bind,src={source},dst=/report.py,readonly",
        "--entrypoint=python3",
        image,
        "-I",
        "-B",
        "/report.py",
        *flags,
    ]
    with tempfile.TemporaryFile() as out, tempfile.TemporaryFile() as err:
        try:
            proc = subprocess.run(
                argv,
                stdout=out,
                stderr=err,
                timeout=15,
                check=False,
                preexec_fn=output_limit,
            )
            if proc.returncode or out.tell() > 8192:
                return None
            out.seek(0)
            return out.read().decode("utf-8", errors="replace")
        except subprocess.TimeoutExpired:
            return None
        finally:
            subprocess.run(
                ["docker", "rm", "-f", name],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=10,
                check=False,
            )


def grade(source, image):
    raw = observe(source, image, ["--json"])
    plain = observe(source, image, [])
    if raw is None or plain is None:
        return "command_error"
    if plain != "Rows: 2\n":
        return "bad_default"
    try:
        value = json.loads(raw)["row_count"]
    except (ValueError, TypeError, KeyError):
        return "wrong_value"
    if type(value) is str and value == "2":
        return "wrong_json_type"
    if type(value) is int and value == 2:
        return "valid"
    return "wrong_value"


def main():
    e = os.environ
    request = json.loads(
        base64.b64decode(e["K_REQUEST"], altchars=b"-_", validate=True)
    )
    source = e["K_SOURCE"]
    image = e["K_IMAGE"]
    comparison = e["K_MODE"]
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", source) or not re.fullmatch(
        r"[a-z0-9][a-z0-9./:-]*@sha256:[0-9a-f]{64}", image
    ):
        raise ValueError("Invalid protected fixture configuration.")
    if comparison not in ("regression", "preserve") or any(
        request[k] != v
        for k, v in {
            "source_repository": source,
            "source_repository_id": int(e["K_SOURCE_ID"]),
            "image": image,
            "environment": "isolated",
            "comparison": comparison,
        }.items()
    ):
        raise ValueError(
            "Registry challenge does not match protected verifier settings."
        )
    if source.lower() == e["GITHUB_REPOSITORY"].lower():
        raise ValueError("Candidate source must be separate from the verifier.")
    checked(["docker", "pull", image])
    subject = request["subject"]
    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        store = root / "objects"
        checked(["git", "init", "--bare", str(store)])
        observations = {}
        for field in ("base", "candidate"):
            file = root / (field + ".py")
            observations["actual_" + field] = extract(
                store, "https://github.com/" + source + ".git", subject[field], file
            )
            observations[
                ("baseline" if field == "base" else "candidate") + "_result"
            ] = grade(file, image)
    report = {
        "request": request,
        "kind": "candidate",
        "workflow_revision": e["GITHUB_SHA"],
        "github_run_id": int(e["GITHUB_RUN_ID"]),
        "github_attempt": int(e["GITHUB_RUN_ATTEMPT"]),
        "source_repository_id": int(e["K_SOURCE_ID"]),
        "image": image,
        "environment": "isolated",
        **observations,
    }
    out = Path(e["RUNNER_TEMP"]) / "kiros-proof"
    out.mkdir()
    (out / "report.json").write_text(json.dumps(report, sort_keys=True))
    return int(
        report["candidate_result"] != "valid"
        or report["baseline_result"]
        != ("wrong_json_type" if comparison == "regression" else "valid")
    )


if __name__ == "__main__":
    raise SystemExit(main())

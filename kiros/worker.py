"""One supervised work claim, using a private Git clone and the ordinary RPC API."""

import base64
import json
import os
import shlex
import signal
import subprocess
import tempfile
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

from . import check_observations, git_material, isolation, playbooks
from .core import RPCError
from .evidence import definition_digest
from .paths import contained, digest, state_root
from .setup import load_inputs


def key():
    return "worker-" + uuid.uuid4().hex


def git(repo, *args):
    return git_material.git(repo, *args).stdout.decode(errors="replace").strip()


def result_artifact(rpc, rid, data, media_type, label):
    meta = {
        "run_id": rid,
        "bytes": len(data),
        "sha256": digest(data),
        "label": label,
        "media_type": media_type,
    }
    if len(data) <= 1024 * 1024:
        return rpc(
            "artifact.put",
            {**meta, "data_base64": base64.b64encode(data).decode()},
            key=key(),
        )
    upload = rpc("artifact.begin", meta, key=key())
    transfer = getattr(rpc, "transfer", None)
    if transfer is None:
        raise ValueError("This worker needs an authenticated staged-transfer adapter")
    transfer(upload["put_url"], "PUT", data, upload["headers"])
    return rpc("artifact.complete", {"upload_id": upload["upload_id"]}, key=key())


def pinned_input(rpc, run, kind):
    item = rpc("run.input", {"run_id": run["run_id"], "kind": kind})
    raw = base64.b64decode(item["data_base64"], validate=True)
    if item["digest"] != run["pins"][kind + "_digest"] or digest(raw) != item["digest"]:
        raise ValueError(f"{kind} bytes do not match the admitted pins")
    return json.loads(raw)


def procedure(repo, root, run, lock, destination):
    lock_digest = run["pins"]["lock_digest"]
    procedure_text, binding = playbooks.resolve(
        repo, root, lock, lock_digest, run["playbook"], run["runtime"]
    )
    for pack in lock["packs"]:
        for relative in pack["files"]:
            target = contained(destination / pack["id"], relative)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(
                playbooks.read_pin(repo, root, lock_digest, pack, relative)
            )
            target.chmod(0o444)
    return procedure_text, binding


def fetch_bundle(rpc, artifact_id, checksum, path):
    handle = rpc("artifact.open", {"artifact_id": artifact_id})
    transfer = getattr(rpc, "transfer", None)
    if not transfer:
        raise ValueError("This worker needs an authenticated artifact transfer adapter")
    data = transfer(handle["url"], "GET")
    if (
        len(data) != handle["bytes"]
        or digest(data) != checksum
        or checksum != handle["sha256"]
    ):
        raise ValueError("Fetched Git material failed its digest check")
    path.write_bytes(data)


def prepare(repo, checkout, run, work, rpc):
    subprocess.run(
        [
            "git",
            "-c",
            "core.hooksPath=/dev/null",
            "clone",
            "--quiet",
            "--no-local",
            "--no-checkout",
            "--no-tags",
            str(repo),
            str(checkout),
        ],
        check=True,
        capture_output=True,
        env=git_material.environment(),
        timeout=120,
    )
    if work.get("material", {}).get("state", "available") != "available":
        raise ValueError("The required candidate material is restricted or unavailable")
    wanted = work.get("subject", {}).get("candidate") or run["base"]
    if not git_material.oid(checkout, wanted):
        material = work.get("material", {}).get("locator", {})
        bundle = checkout.parent / "received.bundle"
        if material.get("kind") == "git_bundle" and getattr(rpc, "transfer", None):
            fetch_bundle(rpc, material["artifact_id"], material["digest"], bundle)
            git(
                checkout,
                "fetch",
                "--no-tags",
                str(bundle),
                "refs/kiros/base:refs/kiros/base",
                "refs/kiros/candidate:refs/kiros/candidate",
            )
            if (
                git_material.oid(checkout, "refs/kiros/base") != run["base"]
                or git_material.oid(checkout, "refs/kiros/candidate") != wanted
            ):
                raise ValueError("Fetched bundle advertises different commits")
        else:
            git_material.git(
                checkout, "fetch", "--no-tags", str(repo), wanted, check=False
            )
    if not git_material.oid(checkout, run["base"]):
        proof = {k: work["lease"][k] for k in ("work_id", "generation", "lease_id")}
        receipt = rpc(
            "work.renew", {"lease": proof, "export_baseline": True}, key=key()
        )
        artifact = receipt["material"]
        bundle = checkout.parent / "baseline.bundle"
        fetch_bundle(rpc, artifact["artifact_id"], artifact["sha256"], bundle)
        heads = git(checkout, "bundle", "list-heads", str(bundle)).split()
        if (
            len(heads) != 2
            or heads[0] != run["base"]
            or not heads[1].startswith("refs/kiros/retained/")
        ):
            raise ValueError("Exported bundle does not advertise the admitted baseline")
        git(checkout, "fetch", "--no-tags", str(bundle), heads[1])
    if not git_material.oid(checkout, run["base"]) or not git_material.oid(
        checkout, wanted
    ):
        raise ValueError("Required baseline or candidate is unavailable")
    git(checkout, "remote", "remove", "origin")
    git(checkout, "checkout", "--quiet", "--detach", wanted)
    git(checkout, "config", "user.email", "kiros@localhost")
    git(checkout, "config", "user.name", "Kiros worker")
    return wanted


def invoke(
    argv,
    cwd,
    prompt,
    heartbeat,
    timeout,
    provider=None,
    sandbox=None,
    procedures=None,
    black_box=False,
):
    allowed = {
        "PATH",
        "LANG",
        "LC_ALL",
        "LC_CTYPE",
        "TMPDIR",
        "TMP",
        "TEMP",
        "TZ",
        "SYSTEMROOT",
    }
    if provider in ("codex", "claude"):
        # The provider subprocess needs its own login, never the controller bearer.
        allowed.update({"HOME", "USER"})
        allowed.update(
            {"CODEX_HOME", "OPENAI_API_KEY"}
            if provider == "codex"
            else {"ANTHROPIC_API_KEY"}
        )
    environment = {k: v for k, v in os.environ.items() if k in allowed}
    if sandbox is not None:
        argv, environment = isolation.wrap(
            argv, sandbox, cwd, procedures=procedures, read_only=black_box
        )
    heartbeat()
    with tempfile.TemporaryFile() as output, tempfile.TemporaryFile() as input_file:
        input_file.write(prompt.encode())
        input_file.seek(0)
        child = subprocess.Popen(
            argv,
            cwd=cwd,
            stdin=input_file,
            stdout=output,
            stderr=subprocess.DEVNULL if black_box else subprocess.STDOUT,
            start_new_session=True,
            env=environment,
        )
        end = time.monotonic() + timeout
        try:
            while child.poll() is None:
                heartbeat()
                remaining = end - time.monotonic()
                if remaining <= 0:
                    raise TimeoutError("Worker command exceeded its time budget")
                try:
                    child.wait(timeout=min(1, remaining))
                except subprocess.TimeoutExpired:
                    continue
        finally:
            # Descendant processes must not keep an old generation alive after lease loss.
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            child.wait()
        size = output.seek(0, 2)
        if black_box and size > 24000:
            raise ValueError("The observed CLI output exceeds the bounded probe size.")
        output.seek(max(0, size - 24000))
        return child.returncode, output.read().decode(errors="replace")


def checks_for(work, profile):
    criteria = work.get("criterion_ids", [])
    requested = set(work["capabilities"])
    named_checks = requested.intersection(profile["checks"])
    named_drivers = requested.difference(profile["checks"])
    named_checks.update(
        cid
        for cid, check in profile["checks"].items()
        if check["driver"] in named_drivers
    )
    for cid, check in profile["checks"].items():
        if (
            work["kind"] in ("review", "verify")
            and named_checks
            and cid not in named_checks
        ):
            continue
        mapped = [criterion for criterion in criteria if criterion == cid]
        if len(criteria) == 1 and cid in named_checks:
            mapped = criteria
        if mapped or (
            work["kind"] == "implement" and "regression_overlay" not in check
        ):
            yield cid, check, profile["capabilities"][check["driver"]], mapped


def test(checkout, driver, heartbeat, timeout, mediated=False, black_box=False):
    cwd = checkout if driver["cwd"] == "." else contained(checkout, driver["cwd"])
    try:
        code, log = invoke(
            driver["argv"],
            cwd,
            "",
            heartbeat,
            min(timeout, driver["timeout_seconds"]),
            sandbox=checkout if mediated else None,
            black_box=black_box,
        )
        return ("pass" if code == 0 else "fail"), log
    except (OSError, TimeoutError) as error:
        return "unavailable", str(error)


def checked_sample(checkout, check, driver, heartbeat, timeout, mediated):
    oracle = check.get("oracle")
    try:
        if oracle:
            check_observations.verify_sources(checkout, oracle)
        if oracle and "black_box" in oracle:
            deadline = time.monotonic() + min(timeout, check["timeout_seconds"])

            def observe(flags):
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise ValueError("The black-box check exhausted its time budget.")
                return test(
                    checkout,
                    {**driver, "argv": [*driver["argv"], *flags]},
                    heartbeat,
                    remaining,
                    mediated=mediated,
                    black_box=True,
                )

            result = check_observations.black_box_sample(checkout, oracle, observe)
            check_observations.verify_sources(checkout, oracle)
            return result
        verdict, log = test(
            checkout,
            driver,
            heartbeat,
            min(timeout, check["timeout_seconds"]),
            mediated=mediated,
        )
        if oracle:
            check_observations.verify_sources(checkout, oracle)
    except (OSError, ValueError) as error:
        verdict, log = "unavailable", str(error)
    return check_observations.sample(oracle, verdict, log)


def reset_to(checkout, revision):
    git(checkout, "reset", "--hard", revision)
    git(checkout, "clean", "-ffdx")


def sample_overlay(
    checkout, base, candidate, check, driver, heartbeat, timeout, mediated
):
    paths = check["regression_overlay"]["test_paths"]
    if not all(contained(checkout, name).is_file() for name in paths):
        return {
            "process": "unavailable",
            "log": "An enrolled overlay test file is missing.",
        }
    reset_to(checkout, base)
    try:
        for name in paths:
            contained(checkout, name)
        git(checkout, "--literal-pathspecs", "checkout", candidate, "--", *paths)
        return checked_sample(checkout, check, driver, heartbeat, timeout, mediated)
    finally:
        reset_to(checkout, candidate)


def run_once(
    rpc, repository, runtime, argv=None, kinds=None, mediated=False, root=None
):
    """Claim one non-delivery unit. rpc(method, params, key=None, version=None) returns the result."""
    repo = Path(repository).resolve()
    root = state_root(repo) if root is None else Path(root).resolve()
    offered = ["runtime:" + runtime]
    if mediated:
        isolation.ensure_supported()
        offered.append("isolation:mediated")
    try:
        installed = json.loads(load_inputs(repo, root)["profile"])
        offered.extend(installed["capabilities"])
        offered.extend(installed["checks"])
    except (FileNotFoundError, ValueError):
        pass
    kinds = kinds or ["investigate", "implement", "review", "verify"]
    if not set(kinds) <= {"investigate", "implement", "review", "verify"}:
        raise ValueError(
            "This execution worker accepts investigate, implement, review and verify work"
        )
    claim = rpc(
        "work.claim", {"kinds": kinds, "capabilities": sorted(set(offered))}, key=key()
    )
    work = claim["work"]
    if work is None:
        return {"worked": False, "retry_after_ms": claim["retry_after_ms"]}
    rid = work["run_id"]
    lease = work["lease"]
    proof = {k: lease[k] for k in ("work_id", "generation", "lease_id")}
    started = time.monotonic()

    def remaining_lease(receipt):
        expires = datetime.fromisoformat(receipt["expires_at"].replace("Z", "+00:00"))
        return max(
            0.0, min(90.0, (expires - datetime.now(timezone.utc)).total_seconds())
        )

    local_expiry = started + remaining_lease(lease)
    interval = max(0.1, min(30, remaining_lease(lease) / 3))
    stopped = threading.Event()
    renewal_errors: list[Exception] = []

    def maintain_lease():
        nonlocal local_expiry
        while not stopped.wait(interval):
            try:
                renewal = rpc("work.renew", {"lease": proof}, key=key())
                local_expiry = time.monotonic() + remaining_lease(renewal)
            except (RPCError, OSError, ValueError, TimeoutError) as error:
                renewal_errors.append(error)
                return

    supervisor = threading.Thread(
        target=maintain_lease, name="kiros-lease-" + work["work_id"], daemon=True
    )
    supervisor.start()

    def heartbeat():
        if time.monotonic() >= local_expiry:
            raise RPCError(
                "lease_lost",
                "The supervised process reached its last confirmed lease deadline",
            )
        if renewal_errors:
            raise renewal_errors[0]

    def checkpoint(
        phase, sequence, completed, remaining, candidate=None, artifacts=None
    ):
        heartbeat()
        rpc(
            "work.renew",
            {
                "lease": proof,
                "checkpoint": {
                    "sequence": sequence,
                    "phase": phase,
                    "completed_steps": completed,
                    "remaining_steps": remaining,
                    "pending_check_ids": [],
                    "artifact_ids": artifacts or [],
                    "base": run["base"],
                    "candidate": candidate,
                },
            },
            key=key(),
        )

    reports = []
    checked_criteria: set[str] = set()
    artifacts = []
    status = "completed"
    summary = ""
    kinds_by_runtime = {
        "codex": ["codex", "exec", "--sandbox", "workspace-write", "-"],
        "claude": ["claude", "-p", "--permission-mode", "acceptEdits"],
    }
    try:
        rpc("work.renew", {"lease": proof}, key=key())
        run = rpc("run.get", {"run_id": rid})
        obj = rpc(
            "objective.get",
            {
                "objective_id": run["objective_id"],
                "objective_revision": run["objective_revision"],
            },
        )
        check_source = (
            work.get("subject", run) if work["kind"] in ("review", "verify") else run
        )
        profile = pinned_input(rpc, check_source, "profile")
        lock = pinned_input(rpc, run, "lock")
        if runtime != run["runtime"]:
            raise ValueError("Run resolved to a different runtime")
        resume_candidate = False
        if work.get("resume_checkpoint"):
            prior = work["resume_checkpoint"]["entry"]
            for aid in prior["artifact_ids"]:
                if rpc("artifact.get", {"artifact_id": aid})["state"] != "ready":
                    raise ValueError("Checkpoint dependency expired: " + aid)
            prior_gen = work["resume_checkpoint"]["generation"]
            if (
                prior.get("candidate")
                and prior["candidate"] == run["candidate"]
                and prior["phase"] in ("candidate", "observed")
                and prior_gen == proof["generation"] - 1
            ):
                history = rpc(
                    "work.history",
                    {"run_id": rid, "unit_id": work["unit_id"], "limit": 200},
                )
                while True:
                    prior_attempt = next(
                        (a for a in history["items"] if a["generation"] == prior_gen),
                        None,
                    )
                    if prior_attempt:
                        resume_candidate = prior_attempt["state"] in (
                            "expired",
                            "cancelled",
                            "blocked",
                            "unknown",
                        )
                        break
                    if not history["next_cursor"]:
                        break
                    history = rpc(
                        "work.history",
                        {
                            "run_id": rid,
                            "unit_id": work["unit_id"],
                            "limit": 200,
                            "cursor": history["next_cursor"],
                        },
                    )
        with tempfile.TemporaryDirectory(prefix="kiros-work-") as temp:
            checkout = Path(temp) / "checkout"
            procedures = Path(temp).resolve() / "procedures"
            raw, binding = procedure(repo, root, run, lock, procedures)
            origin = prepare(repo, checkout, run, work, rpc)
            timeout = run["limits"]["wall_seconds"]
            assigned = list(checks_for(work, profile))
            baseline = {}
            baseline_artifacts = {}
            for cid, check, driver, mapped in assigned:
                if (
                    "regression_overlay" in check
                    or work["kind"] == "investigate"
                    or (work["kind"] != "implement" and not check.get("oracle"))
                ):
                    continue
                reset_to(checkout, run["base"])
                observation = checked_sample(
                    checkout, check, driver, heartbeat, timeout, mediated
                )
                baseline[cid] = observation
                if check.get("oracle"):
                    baseline_artifacts[cid] = result_artifact(
                        rpc,
                        rid,
                        observation["log"].encode(),
                        "text/plain",
                        "Baseline " + cid,
                    )["artifact_id"]
                    artifacts.append(baseline_artifacts[cid])
            # Project checks can generate files. Restore the selected subject before executing it.
            reset_to(checkout, origin)
            checkpoint(
                "prepared",
                1,
                ["Pinned checkout prepared"],
                ["Complete assigned work"],
                run.get("candidate"),
            )
            if work["kind"] in ("investigate", "implement") and not resume_candidate:
                if argv is None and (
                    mediated or run["limits"]["cost_limit_microusd"] is not None
                ):
                    raise ValueError(
                        "Use an enrolled offline command for mediated work or a provider-enforced command for a finite price cap"
                    )
                command = argv or kinds_by_runtime.get(runtime)
                final_message = None
                if argv is None and runtime == "codex":
                    final_message = Path(temp) / "codex-final.txt"
                    command = [
                        "codex",
                        "exec",
                        "--sandbox",
                        "workspace-write",
                        "--output-last-message",
                        str(final_message),
                        "-",
                    ]
                if not command:
                    raise ValueError(
                        "Configure an explicit command for runtime " + runtime
                    )
                brief = {
                    "objective": obj["spec"],
                    "unit": work["unit_id"],
                    "assignment": work.get("assignment"),
                    "dependency_summaries": work.get("dependency_summaries", {}),
                    "role": work["kind"],
                    "effective_delivery_ceiling": run["delivery_ceiling"],
                    "baseline": run["base"],
                    "route": binding,
                    "procedure": raw,
                    "pinned_pack_directory": str(procedures),
                    "resume": work.get("resume_checkpoint"),
                    "last_failure": work.get("last_failure"),
                    "instructions": (
                        "Perform only the assigned unit. Use dependency summaries as context. "
                        "Work within this checkout and summarize the result on stdout. "
                        "The controller handles publication."
                    ),
                }
                code, log = invoke(
                    command,
                    checkout,
                    json.dumps(brief, ensure_ascii=False),
                    heartbeat,
                    timeout,
                    provider=runtime if argv is None else None,
                    sandbox=checkout if mediated else None,
                    procedures=procedures,
                )
                art = result_artifact(
                    rpc, rid, log.encode(), "text/plain", "Agent output"
                )
                artifacts.append(art["artifact_id"])
                if code:
                    raise RuntimeError(
                        f"Agent exited {code}. See artifact {art['artifact_id']}"
                    )
                if final_message is None:
                    summary = log.strip()[-3600:] or "Agent command completed."
                elif final_message.is_file() and not final_message.is_symlink():
                    with final_message.open("rb") as stream:
                        final = stream.read(1_048_576)
                    reply = result_artifact(
                        rpc, rid, final, "text/plain", "Codex final message"
                    )
                    artifacts.append(reply["artifact_id"])
                    summary = (
                        final.decode(errors="replace").strip()[:4096]
                        or "Codex completed without a final message."
                    )
                else:
                    summary = "Codex completed without a final message. The agent output artifact contains the execution log."
                if work["kind"] == "implement":
                    git(checkout, "add", "-A")
                    if git_material.git(
                        checkout, "diff", "--cached", "--quiet", check=False
                    ).returncode:
                        git(
                            checkout,
                            "commit",
                            "-qm",
                            "Kiros objective " + run["objective_id"],
                        )
                    candidate = git(checkout, "rev-parse", "HEAD")
                else:
                    candidate = run.get("candidate")
                if work["kind"] == "implement" or run["mode"] == "investigate":
                    candidate = candidate or run["base"]
                    git(checkout, "update-ref", "refs/kiros/base", run["base"])
                    git(checkout, "update-ref", "refs/kiros/candidate", candidate)
                    bundle = Path(temp) / "candidate.bundle"
                    git(
                        checkout,
                        "bundle",
                        "create",
                        str(bundle),
                        "refs/kiros/base",
                        "refs/kiros/candidate",
                    )
                    art = result_artifact(
                        rpc,
                        rid,
                        bundle.read_bytes(),
                        "application/x-git-bundle",
                        "Candidate Git bundle",
                    )
                    artifacts.append(art["artifact_id"])
                    locator = {
                        "kind": "git_bundle",
                        "artifact_id": art["artifact_id"],
                        "digest": art["sha256"],
                    }
                    for _ in range(3):
                        current = rpc("run.get", {"run_id": rid})
                        if current["candidate"] not in (run["candidate"], candidate):
                            raise ValueError(
                                "Another unit published a candidate. Rebase against the latest subject"
                            )
                        try:
                            run = rpc(
                                "run.candidate",
                                {
                                    "run_id": rid,
                                    "candidate": candidate,
                                    "lease": proof,
                                    "locator": locator,
                                },
                                key=key(),
                                version=current["version"],
                            )
                            break
                        except RPCError as error:
                            if error.code != "version_conflict":
                                raise
                    else:
                        raise ValueError(
                            "Candidate changed concurrently. Reconcile this attempt"
                        )
                    sub = git_material.subject(run, candidate)
            else:
                sub = work.get("subject")
                if not sub:
                    raise ValueError(
                        "Verification needs a published candidate or an explicit verification subject"
                    )
                candidate = sub["candidate"]
            checkpoint(
                "candidate",
                2,
                ["Pinned subject available"],
                ["Record observations"],
                candidate,
                artifacts,
            )
            if work["kind"] != "investigate":
                for cid, check, driver, criteria in assigned:
                    reset_to(checkout, candidate)
                    overlay = check.get("regression_overlay")
                    if overlay:
                        old_product = sample_overlay(
                            checkout,
                            run["base"],
                            candidate,
                            check,
                            driver,
                            heartbeat,
                            timeout,
                            mediated,
                        )
                        baseline_log = result_artifact(
                            rpc,
                            rid,
                            old_product["log"].encode(),
                            "text/plain",
                            "Baseline with candidate tests " + cid,
                        )
                        baseline_artifacts[cid] = baseline_log["artifact_id"]
                        artifacts.append(baseline_log["artifact_id"])
                    observation = checked_sample(
                        checkout, check, driver, heartbeat, timeout, mediated
                    )
                    if overlay:
                        verdict, baseline_state, coverage, diagnosis = (
                            check_observations.classify_overlay(
                                overlay, old_product, observation
                            )
                        )
                    else:
                        verdict, baseline_state, coverage, diagnosis = (
                            check_observations.classify(
                                check.get("oracle"), baseline.get(cid), observation
                            )
                        )
                    log = observation["log"]
                    art = result_artifact(
                        rpc, rid, log.encode(), "text/plain", "Check " + cid
                    )
                    artifacts.append(art["artifact_id"])
                    for criterion in criteria:
                        observation = {
                            "check_id": cid,
                            "criterion_id": criterion,
                            "definition_digest": definition_digest(profile, cid),
                            "expected": "Pinned check exits successfully",
                            "observed": diagnosis + "\n" + log[-3000:],
                            "verdict": verdict,
                            "baseline": baseline_state,
                            "coverage": coverage,
                            "replay": shlex.join(driver["argv"]),
                            "environment": driver["environment"],
                            "artifact_ids": (
                                [baseline_artifacts[cid]]
                                if cid in baseline_artifacts
                                else []
                            )
                            + [art["artifact_id"]],
                        }
                        report = rpc(
                            "evidence.record",
                            {"subject": sub, "check": observation, "lease": proof},
                            key=key(),
                        )
                        reports.append(report["evidence_id"])
                        if verdict == "pass":
                            checked_criteria.add(criterion)
                    if verdict != "pass":
                        status = "failed"
                        summary = (
                            f"Check {cid} returned {verdict}. See {art['artifact_id']}."
                        )
                if (
                    work["kind"] in ("verify", "review")
                    and not reports
                    and status == "completed"
                ):
                    raise ValueError(
                        "Assign a named check to the objective criterion before requesting verification"
                    )
            checkpoint(
                "observed",
                3,
                ["Observed the selected subject"],
                [],
                candidate,
                artifacts,
            )
            summary = summary or "Finished the assigned checks."
    except RPCError as error:
        if error.code == "lease_lost":
            return {"worked": True, "run_id": rid, "status": "lease_lost"}
        status, summary = "blocked", str(error)
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        status = (
            "failed" if isinstance(error, (RuntimeError, TimeoutError)) else "blocked"
        )
        summary = str(error) or type(error).__name__
    finally:
        stopped.set()
        supervisor.join()
    usage = {
        "sequence": 1,
        "elapsed_ms": int((time.monotonic() - started) * 1000),
        "input_tokens": None,
        "output_tokens": None,
        "cost_microusd": None,
        "basis": "unpriced",
    }
    params = {
        "lease": proof,
        "usage": usage,
        "outcome": status,
        "summary": summary[:4096],
        "evidence_ids": reports,
    }
    if status == "blocked":
        params["wait_reason"] = params["summary"]
    if status == "completed":
        kind = "change" if work["kind"] == "implement" else "findings"
        criteria = set(work.get("criterion_ids", []))
        if work["kind"] == "implement" and candidate == run["base"]:
            kind = (
                "existing_fix"
                if criteria and criteria <= checked_criteria
                else "unresolved"
            )
        findings: dict = {
            "kind": kind,
            "summary": params["summary"],
            "artifact_ids": artifacts,
            "evidence_ids": reports,
            "open_criterion_ids": sorted(criteria - checked_criteria),
        }
        if kind == "existing_fix":
            findings["fixed_revision"] = candidate
        params["findings"] = findings
    try:
        rpc("work.finish", params, key=key())
    except RPCError as error:
        if error.code != "lease_lost":
            raise
        status = "lease_lost"
    return {
        "worked": True,
        "run_id": rid,
        "work_id": work["work_id"],
        "status": status,
        "summary": summary,
        "execution_mode": "mediated" if mediated else "observed",
        "evidence_ids": reports,
    }

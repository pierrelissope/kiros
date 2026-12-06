"""Import observations from one independently enrolled, immutable GitHub Actions grader."""

import base64
import copy
import io
import json
import re
import subprocess
import tempfile
import zipfile

from . import artifacts, evidence, execution
from .paths import digest, encode

MAX_ARCHIVE = 256 * 1024
MAX_REPORT = 32 * 1024


class GitHubAPI:
    def bytes(self, path, limit=1024 * 1024):
        with tempfile.TemporaryFile() as output:
            result = subprocess.run(
                ["gh", "api", "--hostname", "github.com", "--method", "GET", path],
                stdout=output,
                stderr=subprocess.DEVNULL,
                timeout=40,
                check=False,
            )
            if result.returncode or output.tell() > limit:
                raise ValueError("GitHub did not return the bounded provider record.")
            output.seek(0)
            return output.read()

    def json(self, path):
        return json.loads(self.bytes(path))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def _enroll(ctx, check_id):
    cfg = json.loads((ctx.root / "github-ci.json").read_bytes())
    require(
        cfg.get("version") == 2 and cfg.get("scope") == ctx.scope,
        "Verifier enrollment belongs to another scope.",
    )
    entry = cfg["checks"][check_id]
    for key in ("verifier_repository", "source_repository"):
        require(
            isinstance(entry[key], str)
            and re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", entry[key]),
            "Invalid enrolled repository.",
        )
    for key in ("verifier_repository_id", "source_repository_id", "workflow_id"):
        require(
            type(entry[key]) is int and entry[key] > 0,
            "Invalid GitHub enrollment identity.",
        )
    require(
        entry["verifier_repository_id"] != entry["source_repository_id"],
        "The verifier requires a separate protected repository.",
    )
    require(
        re.fullmatch(r"[a-f0-9]{40}", entry["workflow_revision"]),
        "A full immutable verifier Git revision is required.",
    )
    for key in ("workflow_path", "grader_path"):
        require(
            re.fullmatch(r"[\w./-]+", entry[key])
            and not entry[key].startswith("/")
            and ".." not in entry[key].split("/"),
            "Invalid enrolled file path.",
        )
    for key in ("workflow_digest", "grader_digest", "definition_digest"):
        require(
            re.fullmatch(r"sha256:[a-f0-9]{64}", entry[key]),
            "Invalid enrolled content digest.",
        )
    require(
        re.fullmatch(r"[\w./:-]+@sha256:[a-f0-9]{64}", entry["image"]),
        "The grader image must be immutable.",
    )
    require(
        entry["comparison"] in ("regression", "preserve"),
        "Invalid baseline comparison.",
    )
    return entry


def enrolled_digest(ctx, check_id):
    path = ctx.root / "github-ci.json"
    if not path.is_file():
        return None
    registration = json.loads(path.read_bytes())
    if registration.get("scope") != ctx.scope or check_id not in registration["checks"]:
        return None
    return digest(encode(_enroll(ctx, check_id)))


def _request(ctx, rid, check_id, criterion_id, grant):
    ctx.require(grant)
    request_run = ctx.get("run", rid)
    subject = request_run.get("verify_subject") or evidence.subject_of(request_run)
    require(subject["candidate"], "Publish a candidate before requesting protected CI.")
    run = ctx.get("run", subject["run_id"])
    config = execution.inputs(ctx, subject["run_id"])
    profile = config["profile"]
    entry = _enroll(ctx, check_id)
    require(
        criterion_id in {c["id"] for c in evidence.revision(ctx, run)["criteria"]},
        "The criterion is outside this objective.",
    )
    definition = profile["checks"][check_id]
    require(
        definition["required_producer"] == "protected_ci",
        "The project did not select protected CI for this check.",
    )
    require(
        evidence.definition_digest(profile, check_id) == entry["definition_digest"],
        "The protected check definition differs from its enrollment.",
    )
    require(
        profile["capabilities"][definition["driver"]]["environment"]
        == entry["environment"],
        "The verified environment differs from the profile.",
    )
    if definition.get("oracle"):
        require(
            bool(definition["oracle"].get("regression"))
            == (entry["comparison"] == "regression"),
            "Verifier comparison differs from the protected oracle.",
        )
    request = {
        "version": 2,
        "scope": ctx.scope,
        "subject": subject,
        "source_repository": entry["source_repository"],
        "source_repository_id": entry["source_repository_id"],
        "check_id": check_id,
        "criterion_id": criterion_id,
        "definition_digest": entry["definition_digest"],
        "environment": entry["environment"],
        "image": entry["image"],
        "comparison": entry["comparison"],
    }
    return entry, request, config["policy"]["evidence_max_age_seconds"]


def challenge(registry, run_id, check_id, criterion_id):
    with registry.transaction() as ctx:
        entry, request, _ = _request(ctx, run_id, check_id, criterion_id, "run.read")
    return {
        "request_b64": base64.urlsafe_b64encode(encode(request)).decode(),
        "workflow_repository": entry["verifier_repository"],
        "workflow_id": entry["workflow_id"],
        "workflow_revision": entry["workflow_revision"],
        "subject": request["subject"],
    }


def _report(archive):
    require(len(archive) <= MAX_ARCHIVE, "Oversized evidence archive.")
    try:
        with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
            files = bundle.infolist()
            require(
                len(files) == 1
                and files[0].filename == "report.json"
                and 0 < files[0].file_size <= MAX_REPORT,
                "Expected one bounded report.json file.",
            )
            with bundle.open(files[0]) as stream:
                raw = stream.read(MAX_REPORT + 1)
            require(len(raw) <= MAX_REPORT, "Oversized attestation report.")
            return json.loads(raw)
    except (zipfile.BadZipFile, RuntimeError, UnicodeError) as exc:
        raise ValueError("Invalid GitHub evidence archive.") from exc


def _trusted_content(api, origin, path, revision, expected):
    response = api.json(f"{origin}/contents/{path}?ref={revision}")
    require(
        response.get("type") == "file"
        and response["path"] == path
        and response["encoding"] == "base64",
        "Missing protected verifier file.",
    )
    content = base64.b64decode("".join(response["content"].splitlines()), validate=True)
    require(
        digest(content) == expected,
        "Protected verifier file digest does not match enrollment.",
    )


def _read(api, entry, request, provider_run):
    rid = int(provider_run)
    require(rid > 0 and str(rid) == str(provider_run), "Invalid GitHub run ID.")
    origin = "repos/" + entry["verifier_repository"]
    ref = entry["workflow_revision"]
    trusted_repo = entry["verifier_repository_id"]
    run = api.json(f"{origin}/actions/runs/{rid}")
    require(
        run["id"] == rid
        and run["repository"]["id"] == trusted_repo
        and run["repository"]["full_name"].lower()
        == entry["verifier_repository"].lower()
        and run["head_repository"]["id"] == trusted_repo,
        "Unexpected workflow repository or run identity.",
    )
    require(
        run["event"] == "workflow_dispatch"
        and run["status"] == "completed"
        and run["conclusion"] in ("success", "failure"),
        "Expected a completed protected workflow dispatch.",
    )
    require(
        run["workflow_id"] == entry["workflow_id"]
        and run["head_sha"] == ref
        and run["path"].split("@", 1)[0] == entry["workflow_path"],
        "Unexpected workflow definition or revision.",
    )
    source = api.json("repos/" + entry["source_repository"])
    require(
        source["id"] == entry["source_repository_id"]
        and source["full_name"].lower() == entry["source_repository"].lower(),
        "Candidate repository identity changed.",
    )
    _trusted_content(api, origin, entry["workflow_path"], ref, entry["workflow_digest"])
    _trusted_content(api, origin, entry["grader_path"], ref, entry["grader_digest"])
    attempt = run["run_attempt"]
    require(type(attempt) is int and attempt > 0, "Missing workflow attempt.")
    jobs = api.json(f"{origin}/actions/runs/{rid}/attempts/{attempt}/jobs?per_page=100")
    require(jobs["total_count"] == len(jobs["jobs"]), "Job page is incomplete.")
    selected = [j for j in jobs["jobs"] if j["name"] == entry["job"]]
    require(len(selected) == 1, "Expected one enrolled grading job.")
    job = selected[0]
    require(
        job["run_id"] == rid
        and job["head_sha"] == ref
        and job["status"] == "completed",
        "Job is outside the protected run.",
    )
    grades = [step for step in job["steps"] if step["name"] == "Grade candidate"]
    uploads = [step for step in job["steps"] if step["name"] == "Publish attestation"]
    require(
        len(grades) == len(uploads) == 1 and uploads[0]["conclusion"] == "success",
        "Protected grading or publishing step is absent.",
    )
    name = f"kiros-attestation-{rid}-{attempt}"
    listing = api.json(
        f"{origin}/actions/runs/{rid}/artifacts?name={name}&per_page=100"
    )
    matches = [item for item in listing["artifacts"] if item["name"] == name]
    require(
        listing["total_count"] == len(listing["artifacts"]) and len(matches) == 1,
        "Missing or ambiguous run artifact.",
    )
    artifact = matches[0]
    require(
        not artifact["expired"]
        and artifact["workflow_run"]["id"] == rid
        and artifact["workflow_run"]["repository_id"] == trusted_repo
        and 0 < artifact["size_in_bytes"] <= MAX_ARCHIVE,
        "Unavailable or unrelated provider artifact.",
    )
    archive = api.bytes(
        f"{origin}/actions/artifacts/{int(artifact['id'])}/zip", MAX_ARCHIVE
    )
    require(
        digest(archive) == artifact["digest"],
        "GitHub artifact archive digest mismatch.",
    )
    report = _report(archive)
    require(
        report.get("request") == request and report.get("kind") == "candidate",
        "Report subject differs from the requested candidate.",
    )
    require(
        report["workflow_revision"] == ref
        and report["github_run_id"] == rid
        and report["github_attempt"] == attempt
        and report["image"] == entry["image"]
        and report["environment"] == entry["environment"],
        "Report execution identity differs from the enrolled run.",
    )
    require(
        report["source_repository_id"] == entry["source_repository_id"]
        and report["actual_base"] == request["subject"]["base"]
        and report["actual_candidate"] == request["subject"]["candidate"],
        "Grader exercised another Git checkout.",
    )
    outcomes = (
        "valid",
        "wrong_json_type",
        "wrong_value",
        "bad_default",
        "command_error",
    )
    before, after = report["baseline_result"], report["candidate_result"]
    require(before in outcomes and after in outcomes, "Unknown report measurement.")
    baseline_ok = before == (
        "wrong_json_type" if entry["comparison"] == "regression" else "valid"
    )
    verdict = (
        "pass"
        if baseline_ok and after == "valid"
        else "fail"
        if baseline_ok
        else "inconclusive"
    )
    expected_conclusion = "success" if verdict == "pass" else "failure"
    require(
        grades[0]["conclusion"] == expected_conclusion
        and job["conclusion"] == expected_conclusion
        and run["conclusion"] == expected_conclusion,
        "Provider job status disagrees with the attested result.",
    )
    return {
        "report": report,
        "workflow_run": rid,
        "attempt": attempt,
        "job_id": job["id"],
        "completed_at": job["completed_at"],
        "archive_digest": artifact["digest"],
        "artifact_id": artifact["id"],
        "verdict": verdict,
        "baseline": "green"
        if before == "valid"
        else "red"
        if before == "wrong_json_type"
        else "unknown",
        "workflow_revision": ref,
        "grader_digest": entry["grader_digest"],
    }


def import_run(registry, run_id, check_id, criterion_id, github_run_id, api=None):
    with registry.transaction() as ctx:
        entry, request, _ = _request(
            ctx, run_id, check_id, criterion_id, "github-ci.import"
        )
    try:
        proof = _read(api or GitHubAPI(), entry, request, github_run_id)
    except (KeyError, TypeError, OSError, subprocess.SubprocessError) as exc:
        raise ValueError(
            "The authenticated GitHub response is incomplete or unavailable."
        ) from exc
    github_run_id = proof["workflow_run"]
    identity = digest(
        encode(
            [entry["verifier_repository_id"], github_run_id, proof["attempt"], request]
        )
    )
    with registry.transaction() as ctx:
        now_entry, now_request, max_age = _request(
            ctx, run_id, check_id, criterion_id, "github-ci.import"
        )
        require(
            entry == now_entry and request == now_request,
            "Run or enrollment changed during provider lookup.",
        )
        observed = artifacts.instant(proof["completed_at"])
        age = (artifacts.instant(ctx.now) - observed).total_seconds()
        require(
            age >= 0 and (max_age is None or age <= max_age),
            "The protected observation is outside the permitted time window.",
        )
        existing = ctx.find("github-ci-import", identity)
        if existing:
            require(
                existing["archive_digest"] == proof["archive_digest"],
                "Previously imported provider attempt now has a different archive.",
            )
            return {
                "evidence": ctx.get("evidence", existing["evidence_id"]),
                "artifact_id": existing["artifact_id"],
                "provider_run": github_run_id,
            }
        # Identity derives from the authenticated provider run and immutable enrollment.
        issuer = copy.copy(ctx)
        issuer.principal = (
            f"github-ci:{entry['verifier_repository_id']}:{entry['workflow_id']}"
        )
        issuer.capabilities = frozenset(
            {
                "producer:protected_ci",
                "check:" + check_id,
                "evidence.write",
                "artifact.write",
                "artifact.read",
            }
        )
        subject = request["subject"]
        a = artifacts.store(
            issuer,
            subject["run_id"],
            encode(proof),
            "application/json",
            "Protected GitHub Actions attestation",
        )
        check = {
            "check_id": check_id,
            "criterion_id": criterion_id,
            "definition_digest": entry["definition_digest"],
            "expected": "Declared baseline and compatible CLI JSON and text output.",
            "observed": f"Baseline {proof['report']['baseline_result']}. Candidate {proof['report']['candidate_result']}.",
            "verdict": proof["verdict"],
            "baseline": proof["baseline"],
            "environment": entry["environment"],
            "coverage": "preserved"
            if proof["verdict"] == "pass"
            else "regressed"
            if proof["verdict"] == "fail"
            else "unassessed",
            "artifact_ids": [a["artifact_id"]],
            "replay": f"GitHub Actions {entry['verifier_repository']} run {github_run_id} attempt {proof['attempt']}",
        }
        e = evidence.handle(
            issuer, "evidence.record", {"subject": subject, "check": check}
        )
        eid = e["evidence_id"]
        origin = ctx.raw("evidence-origin", eid)
        issuer.put(
            "evidence-origin",
            eid,
            dict(
                origin,
                observed_at=proof["completed_at"],
                github_enrollment=digest(encode(entry)),
            ),
        )
        ctx.put(
            "github-ci-import",
            identity,
            {
                "version": 1,
                "run_id": subject["run_id"],
                "evidence_id": eid,
                "artifact_id": a["artifact_id"],
                "archive_digest": proof["archive_digest"],
            },
        )
        return {
            "evidence": e,
            "artifact_id": a["artifact_id"],
            "provider_run": github_run_id,
        }

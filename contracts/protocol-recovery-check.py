#!/usr/bin/env python3
"""Exercise the spec's checkpoint fence and unpublished-candidate representation locally."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tempfile


CONTRACTS = Path(__file__).resolve().parent


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check_checkpoint_restart(directory, calls):
    database = directory / "registry.sqlite"
    db = sqlite3.connect(database)
    db.executescript((CONTRACTS / "store.sql").read_text())
    for workspace in ("atelier", "other"):
        db.execute("INSERT INTO repositories VALUES (?, 'reports', 1)", (workspace,))
    db.execute(
        """INSERT INTO work_queue VALUES
           ('atelier','reports','w17','r17','implement','leased','t',2,'worker-a','expiry','{}')"""
    )
    checkpoint = calls["work.renew"]["response"]["result"]["checkpoint"]
    serialized = json.dumps({"latest_checkpoint": checkpoint})
    update = """UPDATE work_queue SET data=? WHERE workspace_id=? AND repository_id=?
                AND work_id=? AND epoch=? AND holder=? AND state='leased'"""
    accepted = db.execute(update, (serialized, "atelier", "reports", "w17", 2, "worker-a"))
    require(accepted.rowcount == 1, "generation 2 failed to checkpoint")
    db.commit()
    db.close()

    # Start a different connection after the checkpoint, with no attempt-finished operation.
    db = sqlite3.connect(database)
    db.execute("UPDATE work_queue SET epoch=3, holder='worker-b' WHERE work_id='w17' AND epoch=2")
    old = db.execute(update, ("{}", "atelier", "reports", "w17", 2, "worker-a"))
    foreign = db.execute(update, ("{}", "other", "reports", "w17", 3, "worker-b"))
    require(old.rowcount == foreign.rowcount == 0, "an unauthorized worker replaced the checkpoint")
    document, = db.execute("SELECT data FROM work_queue WHERE holder='worker-b' AND epoch=3").fetchone()
    recovered = json.loads(document)["latest_checkpoint"]
    claim = calls["work.claim.resume"]["response"]["result"]["work"]
    history = calls["work.history.crash"]["response"]["result"]["items"][0]
    require(recovered == claim["resume_checkpoint"] == history["latest_checkpoint"], "checkpoint lost")
    require(claim["lease"]["generation"] > recovered["generation"], "stale generation")
    db.close()


def git(directory, *arguments, check=True):
    env = {**os.environ, "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull}
    return subprocess.run(
        ["git", "-c", "user.name=Kiros Fixture", "-c", "user.email=fixture@example.invalid",
         "-c", "commit.gpgsign=false", "-C", str(directory), *map(str, arguments)],
        env=env, check=check, text=True, capture_output=True,
    )


def verify_refs(directory, base, candidate):
    for role, expected in (("base", base), ("candidate", candidate)):
        resolved = git(directory, "rev-parse", "refs/kiros/" + role + "^{commit}").stdout.strip()
        if resolved != expected:
            raise ValueError("mismatched " + role + " OID")


def check_candidate_transfer(directory):
    author = directory / "author"
    verifier = directory / "verifier"
    author.mkdir()
    verifier.mkdir()
    git(author, "init", "-q")
    sample = author / "result.txt"
    sample.write_text("before\n")
    git(author, "add", "result.txt")
    git(author, "commit", "-qm", "base")
    base = git(author, "rev-parse", "HEAD").stdout.strip()
    sample.write_text("after\n")
    git(author, "commit", "-qam", "candidate")
    candidate = git(author, "rev-parse", "HEAD").stdout.strip()
    git(author, "update-ref", "refs/kiros/base", base)
    git(author, "update-ref", "refs/kiros/candidate", candidate)
    bundle = directory / "candidate.bundle"
    git(author, "bundle", "create", bundle, "refs/kiros/base", "refs/kiros/candidate")
    payload = bundle.read_bytes()
    digest = "sha256:" + hashlib.sha256(payload).hexdigest()
    shutil.rmtree(author)
    require(not author.exists(), "author checkout survived")

    # A fixture artifact reader exercises the same scope/grant predicate for all requests.
    store = sqlite3.connect(":memory:")
    store.executescript("""
        CREATE TABLE artifacts (workspace, repository, run, artifact, bytes);
        CREATE TABLE readers (workspace, repository, run, actor);
    """)
    store.execute("INSERT INTO artifacts VALUES (?,?,?,?,?)", ("atelier", "reports", "r17", "ab17", payload))
    store.execute("INSERT INTO readers VALUES (?,?,?,?)", ("atelier", "reports", "r17", "verifier"))
    lookup = """SELECT bytes FROM artifacts JOIN readers USING (workspace,repository,run)
                WHERE workspace=? AND repository=? AND run=? AND artifact=? AND actor=?"""
    for denied in (("other", "reports", "r17", "ab17", "verifier"),
                   ("atelier", "reports", "other-run", "ab17", "verifier"),
                   ("atelier", "reports", "r17", "ab17", "unassigned")):
        require(store.execute(lookup, denied).fetchone() is None, "unauthorized material read")
    received, = store.execute(lookup, ("atelier", "reports", "r17", "ab17", "verifier")).fetchone()
    store.close()
    require("sha256:" + hashlib.sha256(received).hexdigest() == digest, "artifact digest mismatch")
    require("sha256:" + hashlib.sha256(received + b"bad").hexdigest() != digest, "undetected corruption")
    staged = verifier / "received.bundle"
    staged.write_bytes(received)
    bundle.unlink()
    git(verifier, "init", "-q")
    git(verifier, "bundle", "verify", staged)
    git(verifier, "fetch", staged, "refs/kiros/base:refs/kiros/base",
        "refs/kiros/candidate:refs/kiros/candidate")
    verify_refs(verifier, base, candidate)
    try:
        verify_refs(verifier, base, base)
    except ValueError as error:
        require(str(error) == "mismatched candidate OID", "unexpected rejection")
    else:
        raise ValueError("accepted wrong candidate from an otherwise valid bundle")
    require(git(verifier, "cat-file", "-e", "0" * len(candidate) + "^{commit}", check=False).returncode,
            "undeclared commit resolved")
    require(base != candidate, "fixture did not produce a distinct candidate")
    git(verifier, "checkout", "--detach", candidate)
    require((verifier / "result.txt").read_text() == "after\n", "candidate worktree mismatch")


def main():
    calls = json.loads((CONTRACTS / "protocol-examples.json").read_text())["calls"]
    with tempfile.TemporaryDirectory() as workdir:
        directory = Path(workdir)
        check_checkpoint_restart(directory, calls)
        check_candidate_transfer(directory)
    print("Checkpoint persistence and generation fence, scoped Git bundle transfer and checkout verified.")


if __name__ == "__main__":
    main()

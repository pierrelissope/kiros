"""Scoped immutable artifact storage and single-operation transfer handles."""

import base64
import binascii
import hashlib
import hmac
import json
import secrets
from datetime import datetime, timedelta, timezone

MAX_BYTES = 64 * 1024 * 1024
INLINE_BYTES = 1024 * 1024


def instant(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def timestamp(value):
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def digest(data):
    return "sha256:" + hashlib.sha256(data).hexdigest()


def _tables(ctx):
    ctx.db.execute(
        "CREATE TABLE IF NOT EXISTS artifact_content (workspace TEXT, repository TEXT, id TEXT, body BLOB NOT NULL, PRIMARY KEY(workspace,repository,id))"
    )


def _bytes(ctx, key):
    _tables(ctx)
    row = ctx.db.execute(
        "SELECT body FROM artifact_content WHERE workspace=? AND repository=? AND id=?",
        (*ctx.key, key),
    ).fetchone()
    return bytes(row[0]) if row is not None else None


def _save_bytes(ctx, key, data):
    _tables(ctx)
    ctx.db.execute(
        "INSERT INTO artifact_content VALUES(?,?,?,?)", (*ctx.key, key, data)
    )


def _delete_bytes(ctx, key):
    _tables(ctx)
    ctx.db.execute(
        "DELETE FROM artifact_content WHERE workspace=? AND repository=? AND id=?",
        (*ctx.key, key),
    )


def _signing_key(ctx):
    key = _bytes(ctx, "@read-handle-key")
    if key is None:
        key = secrets.token_bytes(32)
        _save_bytes(ctx, "@read-handle-key", key)
    return key


def get_artifact(ctx, artifact_id):
    art = ctx.get("artifact", artifact_id)
    if art["state"] == "ready" and instant(art["expires_at"]) <= instant(ctx.now):
        return dict(art, state="expired")
    return art


def _check(data, metadata, ctx):
    if len(data) != metadata["bytes"] or not hmac.compare_digest(
        digest(data), metadata["sha256"]
    ):
        ctx.fail(
            "digest_mismatch",
            "The artifact length or SHA-256 disagrees with the declared content.",
        )


def store(ctx, run_id, data, media_type, label):
    from .execution import inputs

    ctx.get("run", run_id)
    if len(data) > MAX_BYTES:
        ctx.fail("too_large", "Artifact exceeds the registry transfer limit.")
    days = inputs(ctx, run_id)["profile"]["artifact_retention_days"]
    aid = ctx.id("a")
    doc = {
        "artifact_id": aid,
        "version": 1,
        "run_id": run_id,
        "sha256": digest(data),
        "bytes": len(data),
        "media_type": media_type,
        "state": "ready",
        "expires_at": timestamp(instant(ctx.now) + timedelta(days=days)),
        "label": label,
    }
    _save_bytes(ctx, aid, data)
    _signing_key(ctx)
    return ctx.put("artifact", aid, doc, "artifact.ready", run_id=run_id)


def read_bytes(ctx, artifact_id):
    art = get_artifact(ctx, artifact_id)
    if art["state"] != "ready":
        ctx.fail("artifact_gone", "The artifact has expired or been revoked.")
    data = _bytes(ctx, artifact_id)
    if data is None or digest(data) != art["sha256"]:
        ctx.fail("artifact_gone", "Stored bytes are unavailable.")
    return data


def _transfer_url(ctx, kind, token):
    return (
        (getattr(ctx, "transfer_base", None) or "kiros://transfer").rstrip("/")
        + "/"
        + kind
        + "/"
        + token
    )


def _stage(ctx, token):
    row = ctx.get("upload", token)
    ctx.get("run", row["metadata"]["run_id"])
    if row["actor"] != ctx.principal:
        ctx.fail("forbidden", "Upload belongs to another identity.")
    if instant(row["expires_at"]) <= instant(ctx.now):
        ctx.fail("upload_expired", "Upload window expired.")
    return row


def write_upload(ctx, token, data, headers=None):
    ctx.require("artifact.write")
    stage = _stage(ctx, token)
    if stage.get("artifact_id"):
        ctx.fail("invalid_state", "Upload has already completed.")
    if (
        headers is not None
        and {k.lower(): v for k, v in headers.items()}.get("content-type", "").split(
            ";"
        )[0]
        != "application/octet-stream"
    ):
        ctx.fail("invalid_request", "Transfer requires application/octet-stream.")
    if len(data) > MAX_BYTES or len(data) > stage["metadata"]["bytes"]:
        ctx.fail("too_large", "The upload exceeds its reservation.")
    _check(data, stage["metadata"], ctx)
    old = _bytes(ctx, token)
    if old is None:
        _save_bytes(ctx, token, data)
    elif old != data:
        ctx.fail("digest_mismatch", "A different upload already occupies this handle.")


def read_handle(ctx, token):
    ctx.require("artifact.read")
    try:
        raw, sig = token.split(".")
        if not hmac.compare_digest(
            hmac.digest(_signing_key(ctx), raw.encode("ascii"), "sha256").hex(), sig
        ):
            raise ValueError()
        aid, scope, actor, until = json.loads(
            base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4))
        )
        if (
            scope != list(ctx.key)
            or actor != ctx.principal
            or instant(until) <= instant(ctx.now)
        ):
            raise ValueError()
    except (ValueError, TypeError, binascii.Error, UnicodeError):
        ctx.fail("artifact_gone", "Invalid or expired read handle.")
    return read_bytes(ctx, aid)


def handle(ctx, method, p):
    if method == "artifact.put":
        if p["bytes"] > INLINE_BYTES or len(p["data_base64"]) > 4 * (
            (INLINE_BYTES + 2) // 3
        ):
            ctx.fail("too_large", "Use a staged upload for this artifact.")
        try:
            data = base64.b64decode(p["data_base64"], validate=True)
        except (ValueError, binascii.Error):
            ctx.fail("digest_mismatch", "Invalid base64 artifact.")
        _check(data, p, ctx)
        return store(ctx, p["run_id"], data, p["media_type"], p["label"])
    if method == "artifact.begin":
        ctx.get("run", p["run_id"])
        if p["bytes"] > MAX_BYTES:
            ctx.fail("too_large", "Artifact exceeds the registry transfer limit.")
        token = "u-" + secrets.token_urlsafe(32)
        expires = timestamp(instant(ctx.now) + timedelta(minutes=15))
        ctx.put(
            "upload",
            token,
            {
                "version": 1,
                "metadata": p,
                "actor": ctx.principal,
                "expires_at": expires,
            },
        )
        return {
            "upload_id": token,
            "put_url": _transfer_url(ctx, "upload", token),
            "expires_at": expires,
            "headers": {"Content-Type": "application/octet-stream"},
        }
    if method == "artifact.complete":
        token = p["upload_id"]
        stage = _stage(ctx, token)
        if stage.get("artifact_id"):
            return get_artifact(ctx, stage["artifact_id"])
        data = _bytes(ctx, token)
        if data is None:
            ctx.fail("upload_incomplete", "No bytes have been uploaded.")
        meta = stage["metadata"]
        _check(data, meta, ctx)
        art = store(ctx, meta["run_id"], data, meta["media_type"], meta["label"])
        ctx.put(
            "upload",
            token,
            dict(stage, version=stage["version"] + 1, artifact_id=art["artifact_id"]),
        )
        _delete_bytes(ctx, token)
        return art
    art = get_artifact(ctx, p["artifact_id"])
    if method == "artifact.get":
        return art
    if method == "artifact.revoke":
        ctx.cas(art)
        _delete_bytes(ctx, art["artifact_id"])
        return ctx.put(
            "artifact",
            art["artifact_id"],
            dict(art, state="revoked", version=art["version"] + 1),
            "artifact.revoked",
            run_id=art["run_id"],
        )
    if method == "artifact.open":
        read_bytes(ctx, art["artifact_id"])
        until = timestamp(
            min(instant(art["expires_at"]), instant(ctx.now) + timedelta(minutes=5))
        )
        encoded = (
            base64.urlsafe_b64encode(
                json.dumps([art["artifact_id"], ctx.key, ctx.principal, until]).encode()
            )
            .decode()
            .rstrip("=")
        )
        token = (
            encoded
            + "."
            + hmac.digest(_signing_key(ctx), encoded.encode(), "sha256").hex()
        )
        return {
            "url": _transfer_url(ctx, "read", token),
            "expires_at": until,
            "sha256": art["sha256"],
            "bytes": art["bytes"],
        }
    ctx.fail("unsupported_method", method)


def _preserve_material(ctx, art):
    """Keep live pinned work reproducible while the original evidence handle expires."""
    from . import execution, git_material

    rid = art["run_id"]
    run = ctx.raw("run", rid)
    if run is None:
        return
    state = execution.state(ctx, rid)
    materials = state.get("materials", {})
    candidates = [
        oid
        for oid, m in materials.items()
        if m.get("locator", {}).get("artifact_id") == art["artifact_id"]
    ]
    if not candidates:
        return
    acl = ctx.db.execute(
        "SELECT audience FROM visibility WHERE workspace_id=? AND repository_id=? AND kind=? AND resource_id=?",
        (*ctx.key, "artifact", art["artifact_id"]),
    ).fetchone()
    modified = False
    for candidate in candidates:
        m = materials[candidate]
        active = (
            run["state"] not in ("failed", "completed", "cancelled")
            and run.get("candidate") == candidate
        )
        dependent = ctx.db.execute(
            "SELECT 1 FROM resources WHERE workspace_id=? AND repository_id=? AND ((kind='run' AND json_extract(document,'$.state') NOT IN ('completed','cancelled','failed') AND json_extract(document,'$.verify_subject.run_id')=? AND json_extract(document,'$.verify_subject.candidate')=?) OR (kind='delivery' AND json_extract(document,'$.state') IN ('requested','executing','reconciling') AND json_extract(document,'$.binding.subject.run_id')=? AND json_extract(document,'$.binding.subject.candidate')=?)) LIMIT 1",
            (*ctx.key, rid, candidate, rid, candidate),
        ).fetchone()
        if not acl and git_material.oid(ctx.repository, candidate) == candidate:
            locator = {
                "kind": "repository_object",
                "binding_id": ctx.key[1],
                "oid": candidate,
            }
        elif active or dependent:
            data = _bytes(ctx, art["artifact_id"])
            if data is None or digest(data) != m["locator"]["digest"]:
                continue
            replacement = store(
                ctx,
                rid,
                data,
                art["media_type"],
                "Retained live candidate " + candidate[:12],
            )
            if acl:
                ctx.restrict("artifact", replacement["artifact_id"], json.loads(acl[0]))
            locator = dict(m["locator"], artifact_id=replacement["artifact_id"])
        else:
            continue
        materials[candidate] = dict(m, locator=locator)
        if run.get("candidate") == candidate:
            run["material"] = materials[candidate]
        modified = True
    if modified:
        execution.store(ctx, rid, state)
        ctx.put(
            "run",
            rid,
            dict(run, version=run["version"] + 1),
            "run.material_updated",
            run_id=rid,
        )


def collect(ctx, limit=100):
    """Expire bounded batches of content in this registry scope, retaining audit metadata."""
    ctx.require("registry.maintain")
    if not isinstance(limit, int) or not 1 <= limit <= 1000:
        raise ValueError("Maintenance batch must be between 1 and 1000.")
    rows = ctx.db.execute(
        "SELECT kind,resource_id,document FROM resources WHERE workspace_id=? AND repository_id=? AND kind IN ('artifact','upload') AND julianday(json_extract(document,'$.expires_at'))<=julianday(?) AND (kind='artifact' AND json_extract(document,'$.state')='ready' OR kind='upload' AND json_extract(document,'$.collected') IS NULL) ORDER BY julianday(json_extract(document,'$.expires_at')),resource_id LIMIT ?",
        (*ctx.key, ctx.now, limit),
    ).fetchall()
    counts = {"expired_artifacts": 0, "expired_uploads": 0, "bytes_removed": 0}
    for kind, identity, raw in rows:
        doc = json.loads(raw)
        if kind == "artifact":
            _preserve_material(ctx, doc)
            ctx.put(
                kind,
                identity,
                dict(doc, state="expired", version=doc["version"] + 1),
                "artifact.expired",
                run_id=doc["run_id"],
            )
            counts["expired_artifacts"] += 1
        else:
            ctx.put(
                kind, identity, dict(doc, collected=True, version=doc["version"] + 1)
            )
            counts["expired_uploads"] += 1
        stored = _bytes(ctx, identity)
        if stored is not None:
            counts["bytes_removed"] += len(stored)
            _delete_bytes(ctx, identity)
    return counts

"""Scoped discovery, stable pagination and resumable event projections."""

import hashlib
import json

from .core import PUBLIC_KINDS, canonical, protocol

RETENTION_SECONDS = 30 * 24 * 3600


def grants(ctx):
    epoch = ctx.db.execute(
        "SELECT value FROM visibility_epochs WHERE workspace_id=? AND repository_id=?",
        ctx.key,
    ).fetchone()
    return hashlib.sha256(
        canonical([sorted(ctx.capabilities), epoch[0] if epoch else 0]).encode()
    ).hexdigest()


def watermark(ctx):
    return ctx.db.execute(
        "SELECT next_sequence-1 FROM repositories WHERE workspace_id=? AND repository_id=?",
        ctx.key,
    ).fetchone()[0]


def cursor(ctx, token):
    row = ctx.db.execute(
        """SELECT * FROM registry_cursors WHERE token=? AND workspace_id=? AND repository_id=?
           AND principal=? AND grants=? AND expires>?""",
        (token, *ctx.key, ctx.principal, grants(ctx), ctx.epoch),
    ).fetchone()
    if not row:
        ctx.fail("cursor_expired", "Fetch a fresh authorized snapshot.")
    return row


def add_cursor(ctx, method, query, position, items=None):
    membership = grants(ctx)
    now = ctx.epoch
    ctx.db.execute(
        "DELETE FROM registry_cursors WHERE workspace_id=? AND repository_id=? AND expires<=?",
        (*ctx.key, now),
    )
    if method == "event.list":
        existing = ctx.db.execute(
            """SELECT token FROM registry_cursors WHERE workspace_id=? AND repository_id=? AND principal=?
               AND grants=? AND method='event.list' AND watermark=?""",
            (*ctx.key, ctx.principal, membership, position),
        ).fetchone()
        if existing:
            return existing[0]
    token = ctx.id("view")
    ctx.db.execute(
        "INSERT INTO registry_cursors VALUES (?,?,?,?,?,?,?,?,?,?)",
        (
            token,
            *ctx.key,
            ctx.principal,
            membership,
            method,
            query,
            position,
            canonical(items) if items is not None else None,
            now + RETENTION_SECONDS,
        ),
    )
    return token


def page(ctx, items, params, **projection):
    query = canonical(
        {
            k: v
            for k, v in params.items()
            if k not in {"limit", "cursor", "snapshot_cursor"}
        }
    )
    method = ctx.request["method"]
    offset = 0
    snapshot = params.get("snapshot_cursor")
    if "cursor" in params:
        parts = params["cursor"].split(".")
        if len(parts) != 2 or not parts[1].isdigit() or len(parts[1]) > 12:
            ctx.fail("cursor_expired", "The page cursor is invalid.")
        if snapshot and snapshot != parts[0]:
            ctx.fail("cursor_expired", "The cursor belongs to a different snapshot.")
        snapshot, offset = parts[0], int(parts[1])
    if snapshot:
        row = cursor(ctx, snapshot)
        if row["method"] != method or row["query"] != query:
            ctx.fail("cursor_expired", "The page filters or method changed.")
        page_data = json.loads(row["items"])
        items, projection = page_data["items"], page_data["projection"]
    else:
        snapshot = add_cursor(
            ctx,
            method,
            query,
            watermark(ctx),
            {"items": items, "projection": projection},
        )
    limit = params.get("limit", 50)
    end = offset + limit
    return {
        **projection,
        "items": items[offset:end],
        "next_cursor": f"{snapshot}.{end}" if end < len(items) else None,
        "snapshot_cursor": snapshot,
    }


def events(ctx, params):
    after = 0
    if "after" in params:
        after_row = cursor(ctx, params["after"])
        if after_row["method"] not in {"event.list", "state.list"}:
            ctx.fail(
                "cursor_expired", "Resume from an event cursor or a state snapshot."
            )
        after = after_row["watermark"]
    limit = params.get("limit", 50)
    items: list[dict] = []
    position = after
    rows = ctx.db.execute(
        """SELECT sequence,document FROM events WHERE workspace_id=? AND repository_id=? AND sequence>?
           ORDER BY sequence""",
        (*ctx.key, after),
    )
    for seq, payload in rows:
        event = json.loads(payload)
        kind = event["resource"]
        capability = "run.read" if kind == "work" else kind + ".read"
        if (
            not ctx.has(capability)
            or not ctx.visible(kind, event["resource_id"])
            or not ctx.visible("event", event["event_id"])
        ):
            position = seq
            continue
        if event.get("run_id") and not ctx.visible("run", event["run_id"]):
            position = seq
            continue
        if len(items) == limit:
            break
        position = seq
        event["cursor"] = add_cursor(ctx, "event.list", "", seq)
        items.append(event)
    else:
        return {
            "events": items,
            "next_cursor": add_cursor(ctx, "event.list", "", position),
            "has_more": False,
        }
    return {
        "events": items,
        "next_cursor": add_cursor(ctx, "event.list", "", position),
        "has_more": True,
    }


def handle(ctx, method, params):
    if method == "contract.describe":
        catalog = protocol()["x-methods"]
        methods = sorted(
            name
            for name, operation in catalog.items()
            if ctx.has(operation["capability"])
        )
        caps = {catalog[name]["capability"] for name in methods}
        caps.update(c for c in ctx.capabilities if c != "*")
        if "source" in params:
            system = params["source"]
            ctx.require("source:" + system)
            binding = ctx.raw("source_binding", system)
            if (
                binding
                and "principals" in binding
                and ctx.principal not in binding["principals"]
            ):
                ctx.fail("forbidden", "The source binding excludes this principal.")
            caps.add("source:" + system)

        return {
            "version": 2,
            "methods": methods,
            "capabilities": sorted(caps),
            "profile_available": (ctx.repository / ".kiros/profile.json").is_file(),
            "limits": {
                "page_size_max": 200,
                "inline_artifact_bytes": 1048576,
                "lease_ttl_seconds": 90,
                "dedup_retention_seconds": RETENTION_SECONDS,
                "event_retention_seconds": RETENTION_SECONDS,
            },
        }
    if method == "event.list":
        return events(ctx, params)
    records = []
    for kind in sorted(PUBLIC_KINDS):
        if params.get("resource", kind) != kind or not ctx.has(kind + ".read"):
            continue
        for doc in ctx.records(kind):
            subject = doc.get("subject") or doc.get("binding", {}).get("subject") or {}
            run_id = doc.get("run_id") or subject.get("run_id")
            if "run_id" in params and params["run_id"] != run_id:
                continue
            records.append(
                {
                    "resource": kind,
                    "resource_id": doc[kind + "_id"],
                    "version": doc.get("version", 1),
                }
            )
    return page(ctx, records, params)

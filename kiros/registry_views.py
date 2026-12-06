"""Scoped discovery, stable pagination and resumable event projections."""

import hashlib
import json

from .core import PUBLIC_KINDS, canonical, protocol
from .database import PgConnection

RETENTION_SECONDS = 30 * 24 * 3600
MAX_SNAPSHOT_BYTES = 32 * 1024 * 1024
MAX_SNAPSHOTS = 32
MAX_QUERY_SNAPSHOTS = 4
MAX_EVENT_CURSORS = 512
READER = "workspace_id=? AND repository_id=? AND principal=?"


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


def cursor(ctx, token, *, metadata_only=False):
    columns = "method,watermark" if metadata_only else "*"
    row = ctx.db.execute(
        f"""SELECT {columns} FROM registry_cursors WHERE token=? AND workspace_id=? AND repository_id=?
           AND principal=? AND grants=? AND expires>?""",
        (token, *ctx.key, ctx.principal, grants(ctx), ctx.epoch),
    ).fetchone()
    if not row:
        ctx.fail("cursor_expired", "Fetch a fresh authorized snapshot.")
    return row


def expire(ctx):
    ctx.db.execute(
        "DELETE FROM registry_cursors WHERE workspace_id=? AND repository_id=? AND expires<=?",
        (*ctx.key, ctx.epoch),
    )


def store_cursor(ctx, membership, method, query, position, payload=None):
    token = ctx.id("view" if method == "event.list" else "snap")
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
            payload,
            ctx.epoch + RETENTION_SECONDS,
        ),
    )
    return token


def save_snapshot(ctx, method, query, items):
    expire(ctx)
    reader = (*ctx.key, ctx.principal)
    membership = grants(ctx)
    position = watermark(ctx)
    payload = canonical(items)
    size = len(payload.encode())
    if size > MAX_SNAPSHOT_BYTES:
        ctx.fail(
            "rate_limited",
            "This snapshot exceeds the reader storage budget. Narrow the query.",
        )
    row = ctx.db.execute(
        f"""SELECT token FROM registry_cursors WHERE {READER} AND grants=? AND method=? AND query=?
            AND watermark=? AND items=? ORDER BY expires DESC,token LIMIT 1""",
        (*reader, membership, method, query, position, payload),
    ).fetchone()
    existing = row[0] if row else None

    # Reserve room for this snapshot, retaining recent history across all of this reader's queries.
    bytes_sql = (
        "octet_length(items)"
        if isinstance(ctx.db, PgConnection)
        else "length(CAST(items AS BLOB))"
    )
    rows = ctx.db.execute(
        f"""SELECT token,method,query,{bytes_sql} FROM registry_cursors
            WHERE {READER} AND method<>'event.list' ORDER BY expires DESC,token""",
        reader,
    )
    keep: list[str] = []
    counts = {(method, query): 1}
    evicted = False
    for token, old_method, old_query, stored in rows:
        if token == existing:
            continue
        group = (old_method, old_query)
        if (
            len(keep) + 1 >= MAX_SNAPSHOTS
            or counts.get(group, 0) >= MAX_QUERY_SNAPSHOTS
            or stored + size > MAX_SNAPSHOT_BYTES
        ):
            evicted = True
            continue
        keep.append(token)
        size += stored
        counts[group] = counts.get(group, 0) + 1
    if existing:
        keep.append(existing)
    if evicted:
        trim(ctx, False, keep)
    return existing or store_cursor(ctx, membership, method, query, position, payload)


def trim(ctx, events_only, keep):
    category = "method='event.list'" if events_only else "method<>'event.list'"
    placeholders = ",".join("?" for _ in keep)
    preserve = f" AND token NOT IN ({placeholders})" if keep else ""
    ctx.db.execute(
        f"DELETE FROM registry_cursors WHERE {READER} AND {category}{preserve}",
        (*ctx.key, ctx.principal, *keep),
    )


def event_cursor(ctx, membership, position):
    row = ctx.db.execute(
        f"SELECT token FROM registry_cursors WHERE {READER} AND grants=? AND method='event.list' AND watermark=?",
        (*ctx.key, ctx.principal, membership, position),
    ).fetchone()
    return row[0] if row else store_cursor(ctx, membership, "event.list", "", position)


def filters(params):
    return canonical(
        {
            k: v
            for k, v in params.items()
            if k not in {"limit", "cursor", "snapshot_cursor"}
        }
    )


def cached_inventory_page(ctx, params):
    """Objective and state inventories only change at a committed event or visibility transition."""
    if "cursor" in params or "snapshot_cursor" in params:
        return page(ctx, [], params)
    row = ctx.db.execute(
        f"""SELECT token FROM registry_cursors WHERE {READER} AND grants=? AND method=? AND query=? AND watermark=?
            AND expires>? AND substr(token,1,5)='snap-' ORDER BY expires DESC,token LIMIT 1""",
        (
            *ctx.key,
            ctx.principal,
            grants(ctx),
            ctx.request["method"],
            filters(params),
            watermark(ctx),
            ctx.epoch,
        ),
    ).fetchone()
    if row:
        return page(ctx, [], {**params, "snapshot_cursor": row[0]})
    return None


def page(ctx, items, params, **projection):
    query = filters(params)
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
        snapshot = save_snapshot(
            ctx,
            method,
            query,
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
    expire(ctx)
    membership = grants(ctx)
    after = 0
    if "after" in params:
        after_row = cursor(ctx, params["after"], metadata_only=True)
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
            has_more = True
            break
        position = seq
        event["cursor"] = event_cursor(ctx, membership, seq)
        items.append(event)
    else:
        has_more = False
    next_cursor = event_cursor(ctx, membership, position)
    # Every cursor in this response must remain usable, even when replaying an older page.
    keep = dict.fromkeys([next_cursor, *(item["cursor"] for item in items)])
    recent = ctx.db.execute(
        f"SELECT token FROM registry_cursors WHERE {READER} AND method='event.list' ORDER BY expires DESC,token LIMIT ?",
        (*ctx.key, ctx.principal, MAX_EVENT_CURSORS + 1),
    ).fetchall()
    if len(recent) > MAX_EVENT_CURSORS:
        for (token,) in recent:
            if len(keep) >= MAX_EVENT_CURSORS:
                break
            keep[token] = None
        trim(ctx, True, keep)
    return {"events": items, "next_cursor": next_cursor, "has_more": has_more}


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
    cached = cached_inventory_page(ctx, params)
    if cached is not None:
        return cached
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

"""Single-authority HTTP service for use behind a TLS reverse proxy."""

import hashlib
import hmac
import logging
import sqlite3
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

from . import artifacts
from .core import WIRE_ID, Registry, RPCError
from .paths import encode, read_json, wire_json
from .setup import endpoint, installed


def status_for(code):
    if code == "unauthenticated":
        return 401
    if code == "forbidden":
        return 403
    if code == "not_found":
        return 404
    if code == "too_large":
        return 413
    if code in {"invalid_request", "unsupported_version", "unsupported_method"}:
        return 400
    if code in {
        "artifact_gone",
        "cursor_expired",
        "upload_expired",
        "approval_expired",
    }:
        return 410
    if code == "rate_limited":
        return 429
    if code == "unavailable":
        return 503
    return 409


def failure(code, message, request=None):
    req = request if isinstance(request, dict) else {}

    def field(name):
        value = req.get(name)
        return value if isinstance(value, str) and WIRE_ID.fullmatch(value) else None

    return {
        "version": 2,
        "method": field("method"),
        "request_id": field("request_id"),
        "error": {
            "code": code,
            "message": message,
            "retryable": code in {"unavailable", "rate_limited"},
        },
    }


def scopes(config):
    result = {}
    seen = set()
    for entry in config["repositories"]:
        key = (entry["workspace_id"], entry["repository_id"])
        root = Path(entry["state_root"]).resolve()
        if key in result or root in seen:
            raise ValueError("Duplicate service repository or registry directory")
        seen.add(root)
        result[key] = entry
    return result


class Service:
    def __init__(self, config_path):
        self.path = config_path.resolve()
        config = read_json(self.path)
        self.origin = endpoint(config["public_origin"])
        self.repositories = scopes(config)
        for key, entry in self.repositories.items():
            binding = installed(Path(entry["state_root"]))["binding"]
            if (binding["workspace_id"], binding["repository_id"]) != key:
                raise ValueError("Host scope differs from the installed repository")

    def authorize(self, headers, scope):
        config = read_json(self.path)
        auth = headers.get("Authorization", "").split()
        if len(auth) != 2 or auth[0].lower() != "bearer":
            raise RPCError("unauthenticated", "A service credential is required")
        hashed = hashlib.sha256(auth[1].encode()).hexdigest()
        records = [
            item
            for item in config["principals"]
            if hmac.compare_digest(item["token_sha256"], hashed)
        ]
        if len(records) != 1:
            raise RPCError("unauthenticated", "The service credential is unavailable")
        if not isinstance(scope, dict) or not all(
            isinstance(scope.get(k), str) for k in ("workspace_id", "repository_id")
        ):
            raise RPCError("invalid_request", "Invalid repository scope")
        key = (scope["workspace_id"], scope["repository_id"])

        actor = records[0]["id"]
        rights = self.authority(key, actor)
        entry = self.repositories.get(key)
        if entry is None or not rights:
            raise RPCError("forbidden", "No grant for this repository")
        prefix = (
            self.origin + "/v2/transfer/" + "/".join(quote(k, safe="") for k in key)
        )
        return Registry(
            Path(entry["state_root"]),
            dict(zip(("workspace_id", "repository_id"), key)),
            actor,
            rights,
            repository=Path(entry["repository"]),
            transfer_base=prefix,
            authority=lambda name: self.authority(key, name),
        )

    def authority(self, key, name):
        return {
            cap
            for principal in read_json(self.path)["principals"]
            if principal["id"] == name
            for grant in principal["grants"]
            if (grant["workspace_id"], grant["repository_id"]) == key
            for cap in grant["capabilities"]
        }

    def sweep(self, next_collection, *, repository_key=None, stop=None):
        from .operations import dispatch, pending_deliveries

        entries = (
            self.repositories.items()
            if repository_key is None
            else [(repository_key, self.repositories[repository_key])]
        )
        for key, entry in entries:
            try:
                root = Path(entry["state_root"])
                if (root / "restore-paused").exists():
                    continue
                reg = Registry(
                    root,
                    dict(zip(("workspace_id", "repository_id"), key)),
                    "kiros-dispatch",
                    {"*"},
                    repository=Path(entry["repository"]),
                    authority=lambda name, key=key: self.authority(key, name),
                )
                if time.monotonic() >= next_collection.get(key, 0):
                    with reg.transaction() as ctx:
                        artifacts.collect(ctx)
                    next_collection[key] = time.monotonic() + 3600
                for delivery_id in pending_deliveries(reg):
                    if stop is not None and stop.is_set():
                        return
                    try:
                        dispatch(reg, delivery_id)
                    except (OSError, ValueError, RPCError, sqlite3.Error) as exc:
                        logging.getLogger(__name__).warning(
                            "Delivery %s awaits reconciliation (%s)",
                            delivery_id,
                            type(exc).__name__,
                        )
            except (OSError, ValueError, RPCError, sqlite3.Error) as exc:
                logging.getLogger(__name__).warning(
                    "Repository %s unavailable (%s)", key, type(exc).__name__
                )

    def run(self, server):
        stop = threading.Event()

        def sweep(key):
            next_collection: dict[tuple, float] = {}
            while not stop.is_set():
                try:
                    self.sweep(next_collection, repository_key=key, stop=stop)
                except (ValueError, OSError) as exc:
                    logging.getLogger(__name__).warning(
                        "Service configuration unavailable (%s)", type(exc).__name__
                    )
                stop.wait(2)

        workers = [
            threading.Thread(
                target=sweep,
                args=(key,),
                name=f"kiros-dispatch-{key[0]}-{key[1]}",
                daemon=True,
            )
            for key in self.repositories
        ]
        for worker in workers:
            worker.start()
        try:
            server.serve_forever()
        finally:
            stop.set()
            deadline = time.monotonic() + 5
            for worker in workers:
                worker.join(max(0, deadline - time.monotonic()))

    def serve(self, host, port):
        if host not in {"127.0.0.1", "localhost"}:
            raise ValueError(
                "Bind the HTTP backend to loopback and terminate TLS at the public origin"
            )
        app = self

        class Handler(BaseHTTPRequestHandler):
            def setup(self):
                super().setup()
                self.connection.settimeout(35)

            def log_message(self, fmt, *args):
                # Signed transfer handles must stay out of access logs.
                pass

            def reply(self, status, data, content_type="application/json"):
                self.send_response(status)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(data)

            def body(self, maximum):
                try:
                    size = int(self.headers.get("Content-Length", ""))
                except ValueError:
                    raise RPCError("invalid_request", "A content length is required")
                if size < 0 or size > maximum:
                    raise RPCError("too_large", "Payload exceeds the transfer limit")
                data = self.rfile.read(size)
                if len(data) != size:
                    raise RPCError("invalid_request", "Incomplete request")
                return data

            def route(self):
                req = None
                try:
                    path = urlsplit(self.path).path
                    if self.command == "POST" and path == "/v2/rpc":
                        if self.headers.get_content_type() != "application/json":
                            raise RPCError("invalid_request", "Use application/json")
                        req = wire_json(self.body(2**21))
                        reg = app.authorize(
                            self.headers,
                            req.get("scope") if isinstance(req, dict) else None,
                        )
                        response = reg.rpc(req)
                        return self.reply(
                            status_for(response["error"]["code"])
                            if "error" in response
                            else 200,
                            encode(response),
                        )
                    parts = path.split("/")
                    if len(parts) != 7 or parts[1:3] != ["v2", "transfer"]:
                        raise RPCError("not_found", "Unknown route")
                    scope = {
                        "workspace_id": unquote(parts[3]),
                        "repository_id": unquote(parts[4]),
                    }
                    registry = app.authorize(self.headers, scope)
                    kind, token = parts[5:]
                    if self.command == "PUT" and kind == "upload":
                        data = self.body(artifacts.MAX_BYTES)
                        with registry.transaction() as ctx:
                            artifacts.write_upload(ctx, token, data, self.headers)
                        return self.reply(204, b"")
                    if self.command == "GET" and kind == "read":
                        with registry.transaction() as ctx:
                            data = artifacts.read_handle(ctx, token)
                        return self.reply(200, data, "application/octet-stream")
                    raise RPCError("not_found", "Unknown route")
                except RPCError as exc:
                    self.reply(
                        status_for(exc.code), encode(failure(exc.code, str(exc), req))
                    )
                except (ValueError, UnicodeError):
                    self.reply(
                        400,
                        encode(failure("invalid_request", "Invalid request data", req)),
                    )
                except OSError:
                    self.reply(
                        503,
                        encode(
                            failure(
                                "unavailable", "Service temporarily unavailable", req
                            )
                        ),
                    )

            do_GET = do_PUT = do_POST = route

        return ThreadingHTTPServer((host, port), Handler)

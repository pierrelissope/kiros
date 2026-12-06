"""One protocol client for local terminals, service clients and runner processes."""

import json
import os
import uuid
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from . import artifacts
from .core import Registry, RPCError
from .paths import digest, encode
from .setup import endpoint, installed


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def exchange(
    url, method, data=None, headers=None, limit=2**21, token_env="KIROS_TOKEN"
):
    headers = dict(headers or {})
    token = os.environ.get(token_env)
    if token:
        headers["Authorization"] = "Bearer " + token
    req = Request(url, data=data, method=method, headers=headers)
    try:
        response = build_opener(NoRedirect()).open(req, timeout=60)
    except HTTPError as exc:
        response = exc
    with response:
        body = response.read(limit + 1)
        if len(body) > limit:
            raise ValueError("Service response exceeds the configured limit")
        return response.status, body


class Client:
    def __init__(self, repo, root, token_env="KIROS_TOKEN"):
        self.token_env = token_env
        binding = installed(root)["binding"]
        self.scope = {key: binding[key] for key in ("workspace_id", "repository_id")}
        self.service = (
            endpoint(binding["service_url"]) if binding["state"] == "hosted" else None
        )
        self.registry = (
            None
            if self.service
            else Registry(
                root, self.scope, repository=repo, transfer_base="kiros://transfer"
            )
        )

    def send(self, request):
        if self.registry:
            return self.registry.rpc(request)
        assert self.service is not None
        status, body = exchange(
            self.service + "/v2/rpc",
            "POST",
            encode(request),
            {"Content-Type": "application/json"},
            token_env=self.token_env,
        )
        value = json.loads(body)
        if (
            not isinstance(value, dict)
            or value.get("version") != 2
            or ("error" not in value and status != 200)
        ):
            raise ValueError(f"Invalid RPC response (HTTP {status})")
        return value

    def __call__(self, method, params, key=None, version=None):
        req = {
            "version": 2,
            "request_id": uuid.uuid4().hex,
            "scope": self.scope,
            "method": method,
            "params": params,
        }
        if key is not None:
            req["idempotency_key"] = key
        if version is not None:
            req["expected_version"] = version
        response = self.send(req)
        if "error" in response:
            err = response["error"]
            raise RPCError(
                err["code"],
                err["message"],
                **{k: v for k, v in err.items() if k not in {"code", "message"}},
            )
        if (
            response.get("method") != method
            or response.get("request_id") != req["request_id"]
        ):
            raise ValueError("Registry returned a mismatched reply")
        return response["result"]

    def transfer(self, url, method, data=None, headers=None):
        parts = urlsplit(url)
        if self.registry:
            if parts.scheme != "kiros" or parts.netloc != "transfer":
                raise ValueError("Unexpected local transfer origin")
            kind, token = parts.path.lstrip("/").split("/", 1)
            with self.registry.transaction() as ctx:
                if method == "PUT" and kind == "upload":
                    return artifacts.write_upload(ctx, token, data, headers)
                if method == "GET" and kind == "read":
                    return artifacts.read_handle(ctx, token)
            raise ValueError("Invalid artifact operation")
        if (
            parts.scheme + "://" + parts.netloc != self.service
            or not parts.path.startswith("/v2/transfer/")
            or parts.username
            or parts.fragment
        ):
            raise ValueError("Unexpected service transfer origin")
        status, result = exchange(
            url,
            method,
            data,
            headers,
            limit=artifacts.MAX_BYTES,
            token_env=self.token_env,
        )
        if not 200 <= status < 300:
            raise ValueError(f"Artifact transfer failed (HTTP {status})")
        return result

    def download(self, artifact_id):
        handle = self("artifact.open", {"artifact_id": artifact_id})
        data = self.transfer(handle["url"], "GET")
        if len(data) != handle["bytes"] or digest(data) != handle["sha256"]:
            raise ValueError("Downloaded bytes differ from the artifact receipt")
        return data

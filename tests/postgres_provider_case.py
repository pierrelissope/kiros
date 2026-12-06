"""Conformance cases run by the opt-in disposable PostgreSQL test fixture."""

import json
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, cast
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

from kiros import providers
from kiros.core import Registry
from kiros.paths import digest


class PostgresProviderCases:
    scope: dict[str, str]
    config: dict[str, str]

    def test_provider_target_races(self):
        case = cast(unittest.TestCase, self)
        scope = self.scope
        suffix = uuid4().hex
        target = "canary-" + suffix
        with tempfile.TemporaryDirectory() as td:
            roots = [Path(td) / x for x in ("a", "b")]
            for root in roots:
                root.mkdir()
                (root / "postgres.json").write_text(json.dumps(self.config))
                Registry(root, scope)
            plans = []
            for i, root in enumerate(roots):
                content = f"release {i}".encode()
                binding = {
                    "action": "deploy",
                    "target": {"id": target},
                    "release_digest": digest(content),
                    "from_deployment_id": None,
                }
                plans.append(
                    {
                        "root": str(root),
                        "scope": scope,
                        "delivery": {
                            "delivery_id": suffix + str(i),
                            "binding": binding,
                        },
                        "lookup_only": False,
                        "release_bytes": content,
                    }
                )
            barrier = threading.Barrier(2)

            def race(p):
                barrier.wait(10)
                return providers.perform(p)

            with ThreadPoolExecutor(2) as pool:
                results = list(pool.map(race, plans))
            case.assertCountEqual(
                [r["state"] for r in results], ["succeeded", "failed"]
            )
            wi = next(i for i, r in enumerate(results) if r["state"] == "succeeded")
            winner = plans[wi]
            other = roots[1 - wi]
            case.assertEqual(
                providers.read_environment(other, scope, target)[2],
                winner["release_bytes"],
            )
            case.assertEqual(
                providers.perform(dict(winner, root=str(other), lookup_only=True)),
                results[wi],
            )
            case.assertFalse(
                any((r / "provider-effects.sqlite3").exists() for r in roots)
            )
            # Both controllers see the same pre-POST fence for a single draft effect.
            shared = [dict(winner, root=str(root)) for root in roots]
            barrier = threading.Barrier(2)

            def advance(p):
                barrier.wait(10)
                return providers.draft_phase(p, (None, "branch"))

            with ThreadPoolExecutor(2) as pool:
                case.assertCountEqual(list(pool.map(advance, shared)), [True, False])
            providers.draft_phase(shared[0], ("branch", "branch_ready"))
            barrier = threading.Barrier(2)

            def post(p):
                barrier.wait(10)
                return providers.draft_phase(p, ("branch_ready", "posting"))

            with ThreadPoolExecutor(2) as pool:
                case.assertCountEqual(list(pool.map(post, shared)), [True, False])
            # A different effect cannot pass the global forge target guard on another controller.
            repo = "test/merge-" + suffix
            base = "1" * 40
            candidates = ["2" * 40, "3" * 40]
            merged = "4" * 40
            remote: list[dict[str, Any]] = [
                {
                    "number": i + 1,
                    "head": {"sha": oid, "repo": {"full_name": repo}},
                    "base": {"ref": "main"},
                    "body": "<!-- kiros:scope:" + oid + " -->",
                    "merged": False,
                    "draft": False,
                    "html_url": f"https://example.invalid/{i + 1}",
                }
                for i, oid in enumerate(candidates)
            ]
            writes = []

            def api(method, path, body=None):
                if method == "PUT":
                    writes.append(path)
                    remote[0].update(
                        merged=True,
                        merge_commit_sha=merged,
                        merged_by={"login": "kiros[bot]"},
                    )
                    raise RuntimeError("acknowledgment lost")
                if "?" in path:
                    head = parse_qs(urlparse(path).query)["head"][0].split("/")[-1]
                    return [r for r in remote if r["head"]["sha"] == head]
                if path.endswith("/protection"):
                    return {
                        "restrictions": {"apps": [{"slug": "kiros"}]},
                        "enforce_admins": {"enabled": True},
                    }
                if "/git/ref/" in path:
                    return {"object": {"sha": merged if writes else base}}
                if "/git/commits/" in path:
                    return {"parents": [{"sha": base}, {"sha": candidates[0]}]}
                return remote[int(path.split("/")[-1]) - 1]

            gplans = []
            for i, root in enumerate(roots):
                bind = {
                    "action": "merge",
                    "target": {"id": "main"},
                    "subject": {"candidate": candidates[i]},
                    "expected_target_revision": base,
                }
                gplans.append(
                    {
                        "root": str(root),
                        "scope": scope,
                        "scope_key": "scope",
                        "provider_config": {
                            "repository": repo,
                            "guarded_merge": {"main": "kiros"},
                        },
                        "delivery": {
                            "delivery_id": suffix + "merge" + str(i),
                            "binding": bind,
                        },
                        "lookup_only": False,
                    }
                )
            with patch.object(providers, "_gh", side_effect=api):
                case.assertEqual(providers.perform(gplans[0])["state"], "reconciling")
                blocked = providers.perform(gplans[1])
                case.assertEqual(blocked["state"], "reconciling")
                case.assertIn("Another target effect", blocked["reason"])
                case.assertEqual(
                    providers.perform(
                        dict(gplans[0], root=str(roots[1]), lookup_only=True)
                    )["state"],
                    "succeeded",
                )
                case.assertEqual(providers.perform(gplans[1])["state"], "failed")
                case.assertEqual(len(writes), 1)

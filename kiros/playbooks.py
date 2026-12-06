"""Resolve a project playbook and its pinned runtime binding."""

import json

from .paths import contained, digest
from .setup import load_inputs, pack_root


def read_pin(repo, root, lock_digest, pack, path):
    directory = pack_root(repo, root, pack["id"], lock_digest)
    content = contained(directory, path).read_bytes()
    if digest(content) != pack["files"][path]:
        raise ValueError(f"Pinned content changed: {pack['id']}/{path}")
    return content


def resolve(repo, root, lock, lock_digest, route, runtime):
    pack_id, _, name = route.partition("/")
    pack = next((item for item in lock["packs"] if item["id"] == pack_id), None)
    if pack is None or name not in pack["exports"]:
        raise ValueError(f"Playbook has no pinned export: {route}")
    path = pack["exports"][name]["path"]
    raw = read_pin(repo, root, lock_digest, pack, path)
    expected = {
        "pack": pack_id,
        "export": name,
        "path": path,
        "revision": pack["revision"],
        "sha256": digest(raw),
    }
    portable_path = f"bindings/{route}.json"
    runtime_path = f"bindings/{route}.{runtime}.json"
    matches: dict[str, list[dict]] = {runtime: [], "portable": []}
    for item in lock["packs"]:
        for binding_path in (portable_path, runtime_path):
            if binding_path not in item["files"]:
                continue
            binding = json.loads(read_pin(repo, root, lock_digest, item, binding_path))
            target = binding.get("target")
            if (
                binding.get("format") == "kiros.route-binding.v1"
                and binding.get("source") == expected
                and (
                    target == runtime
                    or (target == "portable" and binding_path == portable_path)
                )
            ):
                matches[target].append(binding)
    candidates = matches[runtime] or matches["portable"]
    if len(candidates) != 1:
        raise ValueError(
            f"Expected one reviewed route binding for {route} on {runtime}; found {len(candidates)}"
        )
    return raw.decode(), candidates[0]


def catalog(repo, root, runtime, *, inputs=None):
    inputs = inputs if inputs is not None else load_inputs(repo, root)
    profile = json.loads(inputs["profile"])
    policy = json.loads(inputs["policy"])
    lock = json.loads(inputs["lock"])
    lock_digest = digest(inputs["lock"])
    runtime = runtime or profile["default_runtime"]
    if runtime not in set(profile["runtimes"]) & set(policy["runtimes"]):
        raise ValueError(
            f"Runtime is unavailable under the effective policy: {runtime}"
        )
    routes = []
    for kind, route in sorted(profile["playbooks"].items()):
        entry = {"intent": kind, "playbook": route}
        try:
            procedure, binding = resolve(repo, root, lock, lock_digest, route, runtime)
        except (ValueError, OSError) as exc:
            routes.append({**entry, "status": "blocked", "reason": str(exc)})
        else:
            title = next(
                (
                    line.lstrip("# ").strip()
                    for line in procedure.splitlines()
                    if line.startswith("#")
                ),
                route,
            )
            routes.append(
                {
                    **entry,
                    "status": "ready",
                    "title": title,
                    "modes": binding.get(
                        "modes", ["investigate", "implement", "verify"]
                    ),
                }
            )
    router_path = "skills/poteto-mode/SKILL.md"
    pack = next((item for item in lock["packs"] if item["id"] == "pstack"), None)
    routing = None
    if pack and router_path in pack["files"]:
        router = read_pin(repo, root, lock_digest, pack, router_path).decode()
        _, section, following = router.partition("\n## Playbooks\n")
        if section:
            routing = following.partition("\n## ")[0].strip()
    return {"runtime": runtime, "routes": routes, "pstack_routing": routing}

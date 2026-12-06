#!/usr/bin/env python3
"""Check v2 spec artifacts and reference vectors. Run from any directory."""
import csv
import hashlib
import json
import re
import sqlite3
import subprocess
import sys
from functools import lru_cache
from pathlib import Path
from urllib.parse import unquote

from jsonschema import Draft202012Validator
from referencing import Registry, Resource

ROOT = Path(__file__).resolve().parents[1]
CONTRACTS = ROOT / "contracts"


def read(name):
    return json.loads((CONTRACTS / name).read_text())


def require(ok, message):
    if not ok:
        raise ValueError(message)


def verify_schema(name, instance):
    schema = read(name)
    Draft202012Validator.check_schema(schema)
    profile_schema = read("profile.schema.json")
    registry = Registry().with_resource(profile_schema["$id"], Resource.from_contents(profile_schema))
    Draft202012Validator(schema, registry=registry).validate(instance)


def path_matches(pattern, path):
    pattern_parts = pattern.split("/")
    parts = path.split("/")

    @lru_cache(maxsize=None)
    def matches(i, j):
        if i == len(pattern_parts):
            return j == len(parts)
        token = pattern_parts[i]
        if token == "**":
            return matches(i + 1, j) or (j < len(parts) and matches(i, j + 1))
        if j == len(parts):
            return False
        component = re.escape(token).replace(r"\*", ".*").replace(r"\?", ".")
        return re.fullmatch(component, parts[j]) is not None and matches(i + 1, j + 1)

    return matches(0, 0)


def classify(before, after):
    if "unknown" in (before, after) or before == after == "absent":
        return "unassessed"
    if after == "absent":
        return "removed"
    if before == "absent":
        return "added_pass" if after == "pass" else "added_failure"
    if before == "fail":
        return "repaired" if after == "pass" else "existing_failure"
    return "regressed" if after == "fail" else "preserved"


def content_revision(files):
    inventory = "".join(f"{path}\t{digest.removeprefix('sha256:')}\n"
                        for path, digest in sorted(files.items()))
    return "sha256:" + hashlib.sha256(inventory.encode()).hexdigest()


def check_binding(path, packs):
    binding = json.loads(path.read_text())
    source = binding["source"]
    pack = next(item for item in packs if item["id"] == source["pack"])
    export = pack["exports"][source["export"]]
    require(binding["format"] == "kiros.route-binding.v1", "unknown binding version")
    require(pack["revision"] == source["revision"], "unmatched playbook revision")
    require(export["path"] == source["path"] and pack["files"][source["path"]] == source["sha256"],
            "unmatched playbook content")
    required = {capability for step in binding["steps"] for capability in step["capabilities"]}
    require(required <= set(export["capabilities"]), "procedure exceeds its declared capabilities")


def check_adopter_example():
    root = ROOT / "examples/pack"
    profile = json.loads((root / "profile.json").read_text())
    lock = json.loads((root / "packs.lock.json").read_text())
    verify_schema("profile.schema.json", profile)
    verify_schema("pack-lock.schema.json", lock)
    oracle = profile["checks"]["cli-contract"]["oracle"]
    require(oracle["black_box"] in oracle["sources"], "missing external black-box assertion source")
    for path, digest in oracle["sources"].items():
        require("sha256:" + hashlib.sha256((root / "fixture" / path).read_bytes()).hexdigest() == digest,
                f"external assertion drift: {path}")
    for pack in lock["packs"]:
        directory = root / "packs" / pack["id"]
        actual = {p.relative_to(directory).as_posix(): "sha256:" + hashlib.sha256(p.read_bytes()).hexdigest()
                  for p in directory.rglob("*") if p.is_file()}
        require(actual == pack["files"] and content_revision(actual) == pack["revision"],
                f"adopter package drift: {pack['id']}")
        for export in pack["exports"].values():
            path = export["path"]
            require(path in actual, "missing adopter export")
            if path.startswith("bindings/"):
                check_binding(directory / path, lock["packs"])
    print("External pack, profile, route bindings and locked capabilities verified.")


def check_profile_and_lock():
    profile = read("profile.example.json")
    lock = read("pack-lock.example.json")
    verify_schema("profile.schema.json", profile)
    policy = read("policy.example.json")
    verify_schema("policy.schema.json", policy)
    for rule in policy["rules"].values():
        require(set(rule["checks"]) <= set(profile["checks"]), "unknown organization check")
    verify_schema("pack-lock.schema.json", lock)
    require(profile["default_runtime"] in profile["runtimes"], "unregistered runtime")
    require(profile["delivery_ceiling"] in profile["allowed_actions"], "ungranted ceiling")
    for check in profile["checks"].values():
        require(check["driver"] in profile["capabilities"], "unregistered driver")
    for rule in profile["rules"].values():
        require(set(rule["checks"]) <= set(profile["checks"]), "unknown check")
        require(not rule["approvals"] or rule["roles"], "unsatisfiable approval")
    with (ROOT / "vendor/manifest.tsv").open() as manifest:
        entries = list(csv.DictReader(manifest, delimiter="\t"))
    exports = set()
    for pack in lock["packs"]:
        if pack["source"] == "embedded:kiros-routes":
            root = ROOT / "kiros/routes"
            expected = {path.relative_to(root).as_posix() for path in root.rglob("*") if path.is_file()}
            require(pack["revision"] == content_revision(pack["files"]), "embedded binding revision drift")
            for binding in pack["exports"].values():
                check_binding(root / binding["path"], lock["packs"])
        else:
            root = ROOT / "vendor" / pack["id"]
            pinned = [row for row in entries if row["package"] == pack["id"]]
            expected = {str(Path(row["local_path"]).relative_to(Path("vendor") / pack["id"])) for row in pinned}
            require(bool(pinned) and all(row["commit"] == pack["revision"] for row in pinned), "pack revision drift")
        require(set(pack["files"]) == expected, f"pack inventory drift: {pack['id']}")
        for path, digest in pack["files"].items():
            actual = hashlib.sha256((root / path).read_bytes()).hexdigest()
            require(digest == "sha256:" + actual, path)
        for name, export in pack["exports"].items():
            require(export["path"] in pack["files"], "missing export")
            exports.add(pack["id"] + "/" + name)
    require(set(profile["playbooks"].values()) <= exports, "unresolved route")
    routes = next(pack for pack in lock["packs"] if pack["id"] == "kiros-routes")
    for route in profile["playbooks"].values():
        require(f"bindings/{route}.json" in routes["files"], "unbound default playbook: " + route)
    vectors = read("policy-vectors.json")
    for pattern, path, expected in vectors["path_cases"]:
        require(path_matches(pattern, path) == expected, f"path {pattern} {path}")
    for case in vectors["requirements"]:
        rules = {}
        for name, rule in profile["rules"].items():
            if case["action"] in rule["actions"] and (not rule["paths"] or any(
                path_matches(pattern, path) for pattern in rule["paths"] for path in case["paths"]
            )):
                rules[name] = rule
        checks = {check for rule in rules.values() for check in rule["checks"]}
        require(sorted(rules) == case["rules"] and sorted(checks) == case["checks"], str(case))
    for before, after, label in vectors["before_after"]:
        require(classify(before, after) == label, f"baseline {before} {after}")
    print("Profile, pack lock, all exported paths and policy vectors verified.")


def check_storage():
    db = sqlite3.connect(":memory:")
    db.executescript((CONTRACTS / "store.sql").read_text())
    for workspace in ("one", "two"):
        db.execute("INSERT INTO repositories VALUES (?, 'repo', 1)", (workspace,))
    db.commit()
    receipt = ("one", "repo", "actor", "objective.submit", "key", "digest", "{}")
    db.execute("INSERT INTO operation_receipts VALUES (?,?,?,?,?,?,?)", receipt)
    db.commit()
    try:
        db.execute("INSERT INTO operation_receipts VALUES (?,?,?,?,?,?,?)", receipt)
    except sqlite3.IntegrityError:
        db.rollback()
    else:
        raise ValueError("duplicate receipt")
    db.execute("INSERT INTO operation_receipts VALUES (?,?,?,?,?,?,?)", ("two", *receipt[1:]))
    db.commit()
    db.execute("INSERT INTO events VALUES ('one','repo',1,'run','r',1,'created','actor','t','{}')")
    db.rollback()
    require(db.execute("SELECT COUNT(*) FROM events").fetchone()[0] == 0, "partial transaction")
    db.close()
    print("SQLite bootstrap, scoped deduplication and rollback verified.")


def check_docs():
    docs = ROOT / "docs"
    english = sorted(docs.glob("*.md"))
    french = sorted((docs / "fr").glob("*.md"))
    missing = {path.name for path in english} - {path.name for path in french}
    require(not missing, f"missing French docs: {', '.join(sorted(missing))}")
    files = [ROOT / "README.md", *english, *french, *sorted((ROOT / "skills").rglob("SKILL.md"))]
    for path in files:
        body = path.read_text()
        require(body.count("```") % 2 == 0, f"unclosed fence: {path.name}")
        for target in re.findall(r"\]\(([^)\s]+)\)", body):
            base = unquote(target.split("#")[0])
            if not base or "://" in base or base.startswith("mailto:"):
                continue
            require((path.parent / base).exists(), f"{path.relative_to(ROOT)}: missing {base}")
    print(f"{len(files)} first-party documents checked for broken file links and fences.")


if __name__ == "__main__":
    check_profile_and_lock()
    check_adopter_example()
    check_storage()
    check_docs()
    subprocess.run([sys.executable, str(CONTRACTS / "protocol-check.py")], check=True)
    subprocess.run([sys.executable, str(ROOT / "vendor/verify.py")], check=True)

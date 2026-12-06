#!/usr/bin/env python3
"""Verify the frozen sources listed in manifest.tsv. Requires Python 3.9+."""

import argparse
import csv
import hashlib
import subprocess
import sys
from pathlib import Path


VENDOR = Path(__file__).resolve().parent
REPO = VENDOR.parent
CHECKOUTS = {
    "pstack": "cursor",
    "cursor-team-kit": "cursor",
    "factory": "factory",
    "codeaf": "codeaf",
    "attractor": "attractor",
    "bombadil": "bombadil",
}


def source_tree(clone, commit, names):
    data = subprocess.check_output(
        ["git", "-C", str(clone), "ls-tree", "-r", "-z", commit, "--", *names]
    )
    entries = {}
    for line in data.split(b"\0"):
        if line:
            attributes, name = line.split(b"\t", 1)
            mode, kind, object_id = attributes.decode().split()
            if kind == "blob":
                entries[name.decode()] = (mode, object_id)
    return entries


def check_package(package, rows, clones):
    errors = []
    package_dir = VENDOR / package
    expected = {row["local_path"] for row in rows}
    actual = {
        path.relative_to(REPO).as_posix()
        for path in package_dir.rglob("*")
        if path.is_file() or path.is_symlink()
    }
    for path in sorted(actual ^ expected):
        state = "missing" if path in expected else "unlisted"
        errors.append(f"{state}: {path}")
    commits = {row["commit"] for row in rows}
    if len(commits) != 1 or len(rows) != len(expected):
        errors.append(f"{package}: duplicate local paths or missing/conflicting revision")
        return errors
    tree = None
    if clones:
        tree = source_tree(clones / CHECKOUTS[package], commits.pop(),
                           [row["upstream_path"] for row in rows])
    for row in rows:
        path = REPO / row["local_path"]
        if row["local_path"] not in actual:
            continue
        if path.is_symlink() or package_dir not in path.resolve().parents:
            errors.append(f"unexpected file type or path: {path}")
            continue
        body = path.read_bytes()
        mode = "100755" if path.stat().st_mode & 0o111 else "100644"
        if hashlib.sha256(body).hexdigest() != row["sha256"] or mode != row["git_mode"]:
            errors.append(f"content or executable mode changed: {path}")
        if tree is not None:
            header = f"blob {len(body)}\0".encode()
            object_id = hashlib.sha1(header + body).hexdigest()
            if tree.get(row["upstream_path"]) != (mode, object_id):
                errors.append(f"upstream mismatch: {path}")
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-root", type=Path,
                        help="Directory holding the upstream Git clones named in docs/upstream-reuse.md")
    args = parser.parse_args()
    with (VENDOR / "manifest.tsv").open(newline="") as manifest:
        rows = list(csv.DictReader(manifest, delimiter="\t"))
    if {r["package"] for r in rows} != set(CHECKOUTS):
        sys.exit("Invalid or missing package in the manifest")
    errors = []
    for package in CHECKOUTS:
        package_rows = [r for r in rows if r["package"] == package]
        errors.extend(check_package(package, package_rows, args.source_root))
    if errors:
        sys.exit("\n".join(errors))
    scope = " and the pinned Git trees" if args.source_root else ""
    print(f"Verified {len(rows)} files against manifest.tsv{scope}.")


if __name__ == "__main__":
    main()

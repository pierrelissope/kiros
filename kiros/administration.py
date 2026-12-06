"""Private, offline registry operations under the local operator identity."""

import hashlib
import json
import os
import shutil
import sqlite3
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from . import objectives, setup
from .core import Registry, validator
from .database import BackendError, postgres_config
from .paths import atomic_write, contained, digest, encode, git, home


def local_registry(repo, root):
    binding = setup.installed(root)["binding"]
    if binding["state"] != "local":
        raise ValueError("Run registry administration on the authoritative host")
    return Registry(
        root,
        {k: binding[k] for k in ("workspace_id", "repository_id")},
        repository=repo,
    )


def copy_db(source, destination):
    with sqlite3.connect(source) as src, sqlite3.connect(destination) as dst:
        src.backup(dst)


def file_digest(path):
    value = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(2**20), b""):
            value.update(chunk)
    return "sha256:" + value.hexdigest()


COORDINATORS = {"campaigns", "intents", "interactions"}


def coordinator_file(name):
    parts = Path(name).parts
    return (
        len(parts) == 2
        and parts[0] in COORDINATORS
        and not parts[1].startswith(".")
        and (
            parts[1].endswith(".json")
            or (parts[0] == "intents" and len(parts[1]) == 64)
        )
    )


def export(repo, root, path):
    if postgres_config(root) is not None:
        raise BackendError(
            "Use native PostgreSQL backup and retain the protected host inputs for this registry."
        )
    registry = local_registry(repo, root)
    with tempfile.TemporaryDirectory() as working:
        folder = Path(working)
        with registry.transaction() as ctx, setup.installation_lock(root, False):
            if (root / "pending.json").exists():
                raise ValueError("Complete the installation before exporting")
            copy_db(registry.path, folder / "registry.sqlite3")
            # This ledger describes the controlled reference provider's external observations.
            if (root / "provider-effects.sqlite3").is_file():
                copy_db(
                    root / "provider-effects.sqlite3",
                    folder / "provider-effects.sqlite3",
                )
            for name in ("install.json", "policy.json"):
                if (root / name).is_file():
                    shutil.copyfile(root / name, folder / name)
            for name in ("inputs", "packs"):
                shutil.copytree(root / name, folder / name)
            for area in COORDINATORS:
                for source in (root / area).glob("*"):
                    relative = source.relative_to(root)
                    if source.is_file() and coordinator_file(str(relative)):
                        (folder / area).mkdir(exist_ok=True)
                        shutil.copyfile(source, folder / relative)
            refs = git(
                repo, "for-each-ref", "--format=%(refname)", "refs/kiros/retained/"
            ).splitlines()
            if refs:
                git(repo, "bundle", "create", str(folder / "candidates.bundle"), *refs)
            sequence = (
                ctx.db.execute(
                    "SELECT next_sequence FROM repositories WHERE workspace_id=? AND repository_id=?",
                    ctx.key,
                ).fetchone()[0]
                - 1
            )
        files = {
            f.relative_to(folder).as_posix(): file_digest(f)
            for f in folder.rglob("*")
            if f.is_file()
        }
        manifest = {
            "protocol": 2,
            "scope": registry.scope,
            "last_sequence": sequence,
            "files": files,
        }
        with path.open("xb") as target:
            os.fchmod(target.fileno(), 0o600)
            with ZipFile(target, "w", compression=ZIP_DEFLATED) as archive:
                archive.writestr("manifest.json", encode(manifest))
                for name in sorted(files):
                    archive.write(folder / name, name)
    return {
        "path": str(path),
        "scope": registry.scope,
        "last_sequence": sequence,
        "files": len(files),
    }


def restore(repo, root, path, apply):
    if postgres_config(root) is not None:
        raise BackendError(
            "Use native PostgreSQL restore and reconcile provider effects before resuming the service."
        )
    if root.exists():
        raise ValueError(
            "Restore requires a new checkout binding with an empty state directory"
        )
    root.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.TemporaryDirectory(dir=root.parent) as temp, ZipFile(path) as archive:
        target = Path(temp) / "restored"
        target.mkdir(mode=0o700)
        manifest = json.loads(archive.read("manifest.json"))
        entries = archive.namelist()
        if (
            manifest["protocol"] != 2
            or len(set(entries)) != len(entries)
            or set(entries) != (set(manifest["files"]) | {"manifest.json"})
        ):
            raise ValueError("Invalid snapshot inventory")
        for name, checksum in manifest["files"].items():
            if (
                name
                not in {
                    "registry.sqlite3",
                    "provider-effects.sqlite3",
                    "install.json",
                    "policy.json",
                    "candidates.bundle",
                }
                and not name.startswith(("inputs/", "packs/"))
                and not coordinator_file(name)
            ):
                raise ValueError("Unexpected snapshot member")
            out = contained(target, name)
            out.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(name) as src, out.open("xb") as dst:
                os.fchmod(dst.fileno(), 0o600)
                shutil.copyfileobj(src, dst, length=2**20)
            if file_digest(out) != checksum:
                raise ValueError("Snapshot digest mismatch: " + name)
        inputs = setup.load_inputs(repo, target)
        profile, policy, lock = (
            json.loads(inputs[key]) for key in ("profile", "policy", "lock")
        )
        setup.profiles.validate(repo, profile, policy, lock)
        for pack in lock["packs"]:
            directory = setup.pack_root(
                repo, target, pack["id"], digest(inputs["lock"])
            )
            if any(
                file_digest(contained(directory, name)) != expected
                for name, expected in pack["files"].items()
            ):
                raise ValueError("Snapshot pack differs from its pinned inventory")
        binding = setup.installed(target)["binding"]
        if (
            any(binding[k] != v for k, v in manifest["scope"].items())
            or binding["state"] != "local"
        ):
            raise ValueError("Snapshot binding mismatch")
        with sqlite3.connect(target / "registry.sqlite3") as db:
            if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("Snapshot database failed integrity checks")
            rows = db.execute(
                "SELECT workspace_id,repository_id,next_sequence FROM repositories"
            ).fetchall()
            key = (binding["workspace_id"], binding["repository_id"])
            if rows != [(*key, manifest["last_sequence"] + 1)]:
                raise ValueError("Snapshot scope or event watermark mismatch")
            count, lo, hi = db.execute(
                "SELECT COUNT(*),MIN(sequence),MAX(sequence) FROM events"
            ).fetchone()
            if count != manifest["last_sequence"] or (count and (lo, hi) != (1, count)):
                raise ValueError("Snapshot event log is discontinuous")
        bundle = target / "candidates.bundle"
        if bundle.exists():
            git(repo, "bundle", "verify", str(bundle))
            if any(
                not row.split(" ", 1)[1].startswith("refs/kiros/retained/")
                for row in git(repo, "bundle", "list-heads", str(bundle)).splitlines()
            ):
                raise ValueError("Snapshot contains non-Kiros refs")
        if apply:
            if bundle.exists():
                git(
                    repo,
                    "fetch",
                    "--no-tags",
                    "--no-write-fetch-head",
                    str(bundle),
                    "refs/kiros/retained/*:refs/kiros/retained/*",
                )
                bundle.unlink()
            atomic_write(target / "restore-paused", encode(manifest["scope"]))
            os.rename(target, root)
        return {
            "applied": apply,
            "paused": apply,
            "scope": manifest["scope"],
            "last_sequence": count,
        }


def import_journal(registry, path, source, legacy_id, apply):
    records: dict[str, dict] = {}
    with path.open("rb") as stream:
        while True:
            offset = stream.tell()
            line = stream.readline()
            if not line:
                break
            try:
                payload = json.loads(line)
                if not isinstance(payload.get("e"), str) or not isinstance(
                    payload.get("t"), str
                ):
                    raise TypeError()
                record_key = str(payload.get("key", offset))
                if record_key in records and records[record_key] != payload:
                    raise ValueError()
                records[record_key] = payload
            except (TypeError, AttributeError, ValueError):
                raise ValueError(
                    f"Malformed or conflicting journal record at byte {offset}"
                )
    initial = next((x for x in records.values() if x["e"] == "submitted"), None)
    if initial is None:
        raise ValueError("Missing submitted record")
    prefix = digest(encode([source, legacy_id]))[7:]
    with registry.transaction() as ctx:
        current = ctx.find("legacy", prefix) or {"records": {}}
        conflicts = sorted(
            k
            for k in records
            if k in current["records"] and records[k] != current["records"][k]
        )
        new = [k for k in records if k not in current["records"]]
        identity = current.get("objective_id")
        if apply and not conflicts:
            if not identity:
                spec = {
                    "intent": initial.get("intent") or "Shape the imported objective",
                    "scope": f"Imported from {source}",
                    "criteria": [
                        {
                            "id": "legacy",
                            "description": initial.get("done_when")
                            or "Define the acceptance criteria.",
                        }
                    ],
                    "delivery_ceiling": "patch",
                    "preserve": [],
                }
                validator("ObjectiveSpec").validate(spec)
                identity = objectives.handle(ctx, "objective.submit", {"spec": spec})[
                    "objective_id"
                ]
            for name in new:
                ctx.emit("objective", identity, 1, "legacy." + records[name]["e"])
            ctx.put(
                "legacy",
                prefix,
                {
                    "source": source,
                    "legacy_id": legacy_id,
                    "objective_id": identity,
                    "records": current["records"] | records,
                    "event_order": list(current.get("event_order", current["records"]))
                    + new,
                },
            )
        return {
            "objective_id": identity,
            "added": len(new),
            "conflicts": conflicts,
            "applied": apply and not conflicts,
        }


def relink(repo, root, other, apply):
    original = other.resolve()
    if (
        not (original / "install.json").is_file()
        or original.parent != (home() / "registries").resolve()
    ):
        raise ValueError(
            "Select an installed registry directory under KIROS_HOME/registries"
        )
    previous = setup.installed(original)
    if root != original and (root / "install.json").exists():
        raise ValueError("This checkout already has its own installation")
    for key, path in setup.FILES.items():
        content = setup.read_if(contained(repo, path))
        if content is None or digest(content) != previous["pins"][key]:
            raise ValueError(
                "The clone does not contain the enrolled project profile and lock"
            )
    if apply:
        link = (
            home()
            / "links"
            / (hashlib.sha256(os.fsencode(repo.resolve())).hexdigest() + ".json")
        )
        atomic_write(link, encode({"registry": original.name}))
    return {"applied": apply, "binding": previous["binding"]}


def handle(repo, root, args):
    if args.verb == "info":
        return {
            "repository": str(repo),
            "state_root": str(root),
            "binding": setup.installed(root)["binding"],
            "paused": (root / "restore-paused").exists(),
        }
    if args.verb == "export":
        return export(repo, root, args.path)
    if args.verb == "restore":
        return restore(repo, root, args.path, args.apply)
    if args.verb == "link":
        return relink(repo, root, args.path, args.apply)
    registry = local_registry(repo, root)
    if args.verb == "history":
        identity = digest(encode([args.source, args.objective]))[7:]
        with registry.transaction() as ctx:
            historical = ctx.get("legacy", identity)
            return {
                "source": args.source,
                "legacy_id": args.objective,
                "objective_id": historical["objective_id"],
                "events": [
                    {"source_key": key, "record": historical["records"][key]}
                    for key in historical.get("event_order", historical["records"])
                ],
            }
    if args.verb == "maintain":
        from .artifacts import collect

        with registry.transaction() as ctx:
            return collect(ctx)
    if args.verb == "resume":
        marker = root / "restore-paused"
        if marker.exists():
            from .operations import dispatch, pending_deliveries

            for did in pending_deliveries(registry):
                with registry.transaction() as ctx:
                    delivery = ctx.get("delivery", did)
                if delivery["state"] in {"executing", "reconciling"}:
                    observed = dispatch(registry, did)
                    if observed["state"] in {"executing", "reconciling"}:
                        raise ValueError("Provider observation required for " + did)
            marker.unlink()
        return {"paused": False}
    return import_journal(registry, args.path, args.source, args.objective, args.apply)

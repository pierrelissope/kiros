"""Release resources and private installation paths."""

import hashlib
import json
import math
import os
import subprocess
import sys
import tempfile
from pathlib import Path

_PACKAGE = Path(__file__).resolve().parent
DATA = _PACKAGE / "_data" if (_PACKAGE / "_data").is_dir() else _PACKAGE.parent


def digest(content):
    return "sha256:" + hashlib.sha256(content).hexdigest()


def encode(value):
    return (
        json.dumps(value, sort_keys=True, indent=2, ensure_ascii=False) + "\n"
    ).encode()


def wire_json(data):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("A JSON field occurs more than once")
            result[key] = value
        return result

    def invalid_constant(value):
        raise ValueError("Expected a finite JSON number")

    def finite_number(value):
        result = float(value)
        if not math.isfinite(result):
            invalid_constant(value)
        return result

    try:
        return json.loads(
            data.decode("utf-8"),
            object_pairs_hook=unique,
            parse_constant=invalid_constant,
            parse_float=finite_number,
        )
    except RecursionError as exc:
        raise ValueError("JSON nesting exceeds the parser limit") from exc


def read_json(path):
    return json.loads(path.read_bytes())


def atomic_write(path, data, mode=0o600):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, temp = tempfile.mkstemp(dir=path.parent, prefix=".kiros-tmp-")
    try:
        with os.fdopen(fd, "wb") as target:
            os.fchmod(target.fileno(), mode)
            target.write(data)
            target.flush()
            os.fsync(target.fileno())
        os.replace(temp, path)
        directory = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        if os.path.exists(temp):
            os.unlink(temp)


def home():
    if "KIROS_HOME" in os.environ:
        return Path(os.environ["KIROS_HOME"]).expanduser().resolve()
    if sys.platform == "darwin":
        return Path.home() / "Library/Application Support/Kiros"
    return (
        Path(os.environ.get("XDG_STATE_HOME", Path.home() / ".local/state")) / "kiros"
    )


def git(root, *args, required=True):
    result = subprocess.run(
        ["git", "-C", str(root), *args], check=False, capture_output=True, text=True
    )
    if required and result.returncode:
        raise ValueError(result.stderr.strip() or "Git command failed")
    return result.stdout.strip()


def repository():
    return Path(git(Path.cwd(), "rev-parse", "--show-toplevel")).resolve()


def state_root(repo):
    key = hashlib.sha256(os.fsencode(repo.resolve())).hexdigest()
    link = home() / "links" / (key + ".json")
    if link.is_file():
        return home() / "registries" / read_json(link)["registry"]
    return home() / "registries" / key


def contained(root, relative):
    parts = relative.split("/")
    if not relative or any(p in {"", ".", ".."} for p in parts) or "\\" in relative:
        raise ValueError(f"Invalid relative path: {relative}")
    result = root
    for part in parts:
        result = result / part
        if result.is_symlink():
            raise ValueError(f"Unexpected symlink in path: {relative}")
    return result

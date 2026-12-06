"""Include the exact source pins selected by the release lock in installed wheels."""

import json
import shutil
from pathlib import Path

from setuptools import setup
from setuptools.command.build_py import build_py


class BuildResources(build_py):
    def run(self):
        super().run()
        root = Path(__file__).resolve().parent
        target = Path(self.build_lib) / "kiros" / "_data"
        for directory in ("contracts", "skills", "examples/pack"):
            shutil.copytree(
                root / directory,
                target / directory,
                dirs_exist_ok=True,
                ignore=shutil.ignore_patterns("__pycache__"),
            )
        lock = json.loads((root / "contracts/pack-lock.example.json").read_text())
        for pack in lock["packs"]:
            base = "examples/bindings" if pack["id"] == "kiros-bindings" else "vendor"
            for name in set(pack["files"]) | (
                {"LICENSE"} if base == "vendor" else set()
            ):
                path = Path(base) / pack["id"] / name
                (target / path).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(root / path, target / path)


setup(cmdclass={"build_py": BuildResources})

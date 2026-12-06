"""Exercise the hosted worker boundary with disposable files and a local listener."""

import json
import platform
import socket
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from kiros import isolation
from kiros.worker import invoke, run_once


class MediatedCommands(unittest.TestCase):
    def test_workspace_is_writable_but_host_git_metadata_and_network_are_denied(self):
        if platform.system() == "Linux":
            try:
                isolation.ensure_supported()
            except ValueError as error:
                self.skipTest(str(error))
        if platform.system() not in ("Linux", "Darwin"):
            self.skipTest("no kernel mediation adapter on this platform")
        with tempfile.TemporaryDirectory() as temp, socket.socket() as listener:
            root = Path(temp)
            repo = root / "checkout"
            (repo / ".git").mkdir(parents=True)
            outside = root / "outside.txt"
            outside.write_text("unchanged")
            (repo / "link").symlink_to(outside)
            (repo / ".git" / "config").write_text("protected")
            listener.bind(("127.0.0.1", 0))
            listener.listen()
            with socket.create_connection(listener.getsockname(), timeout=2):
                connection, _ = listener.accept()
                connection.close()
            # This child also launches another interpreter to exercise inherited enforcement.
            source = """
import json, os, pathlib, socket, subprocess, sys
p=pathlib.Path
p('allowed').write_text('allowed')
def denied(task):
    try:
        task()
    except OSError:
        return True
    return False
host_read=denied(lambda:p(sys.argv[1]).read_text())
host_write=denied(lambda:p(sys.argv[1]).write_text('touched'))
link_write=denied(lambda:p('link').write_text('touched'))
metadata_write=denied(lambda:p('.git/config').write_text('changed config'))
network=denied(lambda:socket.create_connection(('127.0.0.1',int(sys.argv[2])),timeout=1))
child=subprocess.run([sys.executable,'-c','from pathlib import Path; import sys; Path(sys.argv[1]).read_bytes()',sys.argv[1]],capture_output=True)
print(json.dumps([host_read,host_write,link_write,metadata_write,network,child.returncode!=0,'KIROS_TOKEN' not in os.environ]))
"""
            with patch.dict("os.environ", {"KIROS_TOKEN": "disposable-test-only"}):
                code, output = invoke(
                    [
                        sys.executable,
                        "-c",
                        source,
                        str(outside),
                        str(listener.getsockname()[1]),
                    ],
                    repo,
                    "",
                    lambda: None,
                    10,
                    sandbox=repo,
                )
            self.assertEqual(code, 0, output)
            self.assertEqual(json.loads(output), [True] * 7)
            self.assertEqual((repo / "allowed").read_text(), "allowed")
            self.assertEqual(outside.read_text(), "unchanged")
            self.assertEqual((repo / ".git" / "config").read_text(), "protected")

    def test_unknown_platform_fails_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / ".git").mkdir()
            with (
                patch("kiros.isolation.platform.system", return_value="other"),
                self.assertRaisesRegex(ValueError, "no supported"),
            ):
                invoke(
                    [sys.executable, "-c", "pass"],
                    root,
                    "",
                    lambda: None,
                    2,
                    sandbox=root,
                )

    @unittest.skipUnless(platform.system() == "Linux", "Linux namespace admission")
    def test_linux_worker_rejects_missing_or_denied_namespace_before_claim(self):
        try:
            isolation.ensure_supported()
        except ValueError as error:
            with self.assertRaises(ValueError):
                run_once(
                    lambda *a, **k: self.fail("unavailable host claimed work"),
                    Path.cwd(),
                    "codex",
                    kinds=["verify"],
                    mediated=True,
                )
            self.assertTrue(str(error))
        else:
            with (
                patch("kiros.isolation.shutil.which", return_value=None),
                self.assertRaises(ValueError),
            ):
                run_once(
                    lambda *a, **k: self.fail("unavailable host claimed work"),
                    Path.cwd(),
                    "codex",
                    kinds=["verify"],
                    mediated=True,
                )

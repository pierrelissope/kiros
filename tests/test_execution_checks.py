import json
import tempfile
import unittest
from pathlib import Path

from kiros.check_observations import classify, sample, validate_oracle, verify_sources
from kiros.paths import digest


class ProtectedCases(unittest.TestCase):
    def setUp(self):
        self.oracle = {
            "format": "kiros.cases.v1",
            "cases": ["type", "text"],
            "sentinels": ["text"],
            "regression": {"case_id": "type", "failure_id": "wrong-type"},
            "sources": {"driver.py": "unused"},
        }

    def observe(self, verdict, rows, ready=True):
        return sample(
            self.oracle,
            verdict,
            json.dumps({"format": "kiros.cases.v1", "ready": ready, "cases": rows}),
        )

    def test_exact_cause_inventory_and_positive_sentinel(self):
        green = [{"id": "type", "status": "pass"}, {"id": "text", "status": "pass"}]
        red = [{"id": "type", "status": "fail", "failure_id": "wrong-type"}, green[1]]
        candidate = self.observe("pass", green)
        actual = self.observe("fail", red)
        self.assertEqual(
            classify(self.oracle, actual, candidate)[:3], ("pass", "red", "preserved")
        )
        self.assertEqual(
            classify(self.oracle, self.observe("fail", [], ready=False), candidate)[:3],
            ("unavailable", "unknown", "unassessed"),
        )
        wrong = self.observe(
            "fail", [dict(red[0], failure_id="fixture-down"), green[1]]
        )
        self.assertEqual(classify(self.oracle, wrong, candidate)[0], "inconclusive")
        self.assertEqual(
            classify(self.oracle, actual, self.observe("pass", green[:1]))[2], "removed"
        )
        regressed = self.observe("fail", [green[0], dict(green[1], status="fail")])
        self.assertEqual(classify(self.oracle, actual, regressed)[2], "regressed")
        self.assertEqual(
            classify(
                None, sample(None, "fail", "setup error"), sample(None, "pass", "ok")
            )[:3],
            ("pass", "unknown", "unassessed"),
        )

    def test_driver_bytes_are_checked_outside_the_child(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "driver.py"
            path.write_bytes(b"assert fixture")
            self.oracle["sources"] = {"driver.py": digest(path.read_bytes())}
            verify_sources(path.parent, self.oracle)
            path.write_bytes(b"pass")
            with self.assertRaisesRegex(ValueError, "Protected check source differs"):
                verify_sources(path.parent, self.oracle)

    def test_setup_rejects_an_unregistered_sentinel_and_overlapping_regression(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "driver.py"
            path.write_bytes(b"fixture")
            self.oracle["sources"] = {"driver.py": digest(path.read_bytes())}
            validate_oracle(path.parent, self.oracle)
            for sentinel in ["missing", "type"]:
                with self.assertRaises(ValueError):
                    validate_oracle(
                        path.parent, {**self.oracle, "sentinels": [sentinel]}
                    )

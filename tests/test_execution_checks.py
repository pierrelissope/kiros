import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from kiros import setup
from kiros.check_observations import (
    classify,
    classify_overlay,
    sample,
    validate_oracle,
    verify_sources,
)
from kiros.paths import DATA, digest
from kiros.worker import checked_sample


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

    def test_known_debt_cannot_hide_new_red_removed_cases_or_regressions(self):
        self.oracle["cases"].append("existing-debt")
        self.oracle["known_failures"] = {"existing-debt": "known-debt"}
        type_red = {"id": "type", "status": "fail", "failure_id": "wrong-type"}
        type_green = {"id": "type", "status": "pass"}
        sentinel = {"id": "text", "status": "pass"}
        debt = {"id": "existing-debt", "status": "fail", "failure_id": "known-debt"}
        baseline = self.observe("fail", [type_red, sentinel, debt])
        checks = (
            ([type_green, sentinel, debt], ("pass", "red", "preserved")),
            (
                [type_green, sentinel, debt, {"id": "new", "status": "fail"}],
                ("fail", "red", "added"),
            ),
            ([type_green, debt], ("fail", "unknown", "removed")),
            (
                [type_green, dict(sentinel, status="fail"), debt],
                ("fail", "red", "regressed"),
            ),
            (
                [type_green, sentinel, dict(debt, failure_id="new-debt")],
                ("fail", "red", "regressed"),
            ),
        )
        for candidate, expected in checks:
            with self.subTest(candidate=candidate):
                self.assertEqual(
                    classify(self.oracle, baseline, self.observe("fail", candidate))[
                        :3
                    ],
                    expected,
                )

    def test_overlay_requires_the_expected_baseline_failure(self):
        overlay = {"failure_marker": "wrong-type"}
        candidate = sample(None, "pass", "OK")
        for baseline in (
            sample(None, "pass", "OK"),
            sample(None, "fail", "missing dependency"),
        ):
            self.assertEqual(
                classify_overlay(overlay, baseline, candidate)[0], "inconclusive"
            )
        baseline = sample(None, "fail", "AssertionError: wrong-type")
        self.assertEqual(
            classify_overlay(overlay, baseline, candidate)[:2], ("pass", "red")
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


class ShippedCLIOracle(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        pack = DATA / "examples/pack"
        self.checkout = self.root / "external-project"
        shutil.copytree(pack / "fixture", self.checkout)
        shutil.copytree(pack / "packs", self.checkout / ".kiros/packs")
        shutil.copyfile(
            pack / "packs.lock.json", self.checkout / ".kiros/packs.lock.json"
        )
        self.profile = json.loads((pack / "profile.json").read_bytes())
        self.definition = self.profile["checks"]["cli-contract"]
        self.oracle = self.definition["oracle"]
        subprocess.run(["git", "init", "-q", str(self.checkout)], check=True)

    def capture(self):
        return checked_sample(
            self.checkout,
            self.definition,
            self.profile["capabilities"]["cli-contract"],
            lambda: None,
            10,
            mediated=False,
        )

    def test_protected_ci_example_pins_the_registered_definition(self):
        from kiros.evidence import definition_digest

        self.profile["checks"]["cli-contract"]["required_producer"] = "protected_ci"
        example = (
            Path(__file__).resolve().parents[1]
            / "examples/github-ci/enrollment.example.json"
        )
        entry = json.loads(example.read_bytes())["checks"]["cli-contract"]
        self.assertEqual(
            entry["definition_digest"], definition_digest(self.profile, "cli-contract")
        )

    def test_external_setup_pins_assertions_and_rejects_replaced_or_missing_source(
        self,
    ):
        state = self.root / "registry"
        plan = setup.plan(self.checkout, state, {"profile": self.profile}, adopt=True)
        setup.apply(self.checkout, state, plan["plan"])
        pinned = json.loads(setup.load_inputs(self.checkout, state)["profile"])[
            "checks"
        ]["cli-contract"]
        self.assertEqual(self.definition, pinned)
        assertions = self.checkout / self.oracle["black_box"]
        assertions.write_text("{}")
        self.assertEqual(self.capture()["process"], "unavailable")
        with self.assertRaisesRegex(ValueError, "Protected check source differs"):
            setup.plan(self.checkout, state, {"profile": self.profile}, adopt=True)
        assertions.unlink()
        self.assertEqual(self.capture()["process"], "unavailable")

    def test_black_box_grades_the_product_and_preserves_original_tests(self):
        base = self.capture()
        self.assertEqual(base["cases"]["count-type"], ("fail", "row-type"))
        self.assertEqual(base["cases"]["text-mode"], ("pass", None))
        original = self.checkout / "test_report_contract.py"
        self.assertIn("test_machine_output_has_integer_count", original.read_text())
        original.write_text(
            "import unittest\nclass Local(unittest.TestCase):\n def test_feedback(self): self.assertTrue(True)\n"
        )
        self.assertEqual(
            classify(self.oracle, base, self.capture())[:3],
            ("fail", "red", "preserved"),
        )
        product = self.checkout / "report.py"
        fixed = product.read_text().replace("str(count)", "count")
        product.write_text(fixed)
        self.assertEqual(
            classify(self.oracle, base, self.capture())[:3],
            ("pass", "red", "preserved"),
        )
        product.write_text(fixed.replace("Rows: {count}", "Total: {count}"))
        self.assertEqual(
            classify(self.oracle, base, self.capture())[:3],
            ("fail", "red", "regressed"),
        )

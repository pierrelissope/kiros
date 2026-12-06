import json
from pathlib import Path
import subprocess
import sys
import unittest


COMMAND = Path(__file__).with_name("report.py")


class ReportContract(unittest.TestCase):
    def run_report(self, *args):
        return subprocess.run(
            [sys.executable, str(COMMAND), *args], capture_output=True, text=True, check=True
        ).stdout

    def test_machine_output_has_integer_count(self):
        result = json.loads(self.run_report("--json"))
        self.assertIs(type(result["row_count"]), int)
        self.assertEqual(result["row_count"], 2)

    def test_default_output_stays_readable(self):
        self.assertEqual(self.run_report(), "Rows: 2\n")


if __name__ == "__main__":
    unittest.main()

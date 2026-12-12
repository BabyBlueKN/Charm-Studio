"""Regression checks for an installed profile bundle older than the catalog."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


class CatalogGate(unittest.TestCase):
    def test_missing_and_malformed_rules_block_but_keep_reporting(self):
        with TemporaryDirectory() as tmp:
            studio = Path(tmp)
            info = studio / "info"
            info.mkdir()
            filament = studio / "profiles" / "BBL" / "filament"
            filament.mkdir(parents=True)
            (filament / "filaments_color_codes.json").write_text('{"data":[]}')
            (studio / "profiles" / "BBL.json").write_text('{"version":"1","machine_model_list":[]}')
            catalog = studio / "catalog.json"
            data = {"source": {"profilesVersion": "1"}, "printers": [], "filaments": [], "processes": []}
            catalog.write_text(json.dumps(data))
            rules = info / "multi_nozzle_rules.json"

            def run():
                return subprocess.run([sys.executable, "-I", str(Path(__file__).with_name("catalog.py")),
                                       str(catalog), "--studio", tmp], capture_output=True, text=True)

            for content in (None, "{", '{"printer_models":false}'):
                if content:
                    rules.write_text(content)
                result = run()
                self.assertEqual(result.returncode, 1)
                self.assertIn("Mixed nozzle compatibility unverified", result.stdout)
                self.assertIn("process preset values", result.stdout)
                self.assertNotIn("Traceback", result.stderr)
            rules.write_text('{"printer_models":{}}')
            self.assertEqual(run().returncode, 0)
            data["printers"].append({"name": "Absent", "presets": [{"name": "Missing", "nozzleMm": 0.4}]})
            catalog.write_text(json.dumps(data))
            result = run()
            self.assertEqual(result.returncode, 1)
            self.assertIn("Reference preset missing", result.stdout)
            self.assertIn("process preset values", result.stdout)


if __name__ == "__main__":
    unittest.main()

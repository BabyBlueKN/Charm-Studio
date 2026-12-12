"""Regression checks on verified joint coupons and an injected obstruction."""
import hashlib
import io
import unittest
from zipfile import ZipFile

import trimesh

from charm_coupons import DIGEST, KIT
from charm_sweep import assemble, sweep


class CouponSweep(unittest.TestCase):
    def setUp(self):
        raw = KIT.read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(), DIGEST)
        names = ["Jaw_firm_0.05", "Lever_L7_B5.10", "Rim_B5.05", "stamp", "halfrod", "Ring_315_7.1"]
        with ZipFile(io.BytesIO(raw)) as source:
            self.parts = {n: trimesh.load_mesh(io.BytesIO(source.read(f"Reference/R23_3/{n}.stl")),
                                               file_type="stl") for n in names}

    def test_sweep_with_cam_engagement(self):
        bodies = assemble(self.parts)
        self.assertEqual(len(bodies), 7)
        self.assertAlmostEqual(bodies["Lever"].bounds[0, 2], -0.35, places=4)
        report = sweep(self.parts)
        self.assertFalse(report["unexpected_overlap"])
        self.assertEqual([s["degrees"] for s in report["angles"]], [i / 4 for i in range(361)])
        for i in (0, 360):
            self.assertLess(report["angles"][i]["cam_candidate_mm2"], 1e-6)
        for body in ("Jaw", "Rim"):
            self.assertGreater(report["peak_moving"][body + "/cam_candidate_mm2"]["mm2"], 1)

    def test_moving_obstruction_between_endpoints(self):
        # In print coordinates the stamp is upside down. The obstruction
        # intersects only the middle of the sweep, away from the dimple.
        self.parts["stamp"] = trimesh.creation.box(extents=[1, 1, 1]).apply_translation([7, -9, -2])
        report = sweep(self.parts)
        self.assertTrue(report["unexpected_overlap"])
        self.assertGreater(report["peak_moving"]["stamp/other_mm2"]["mm2"], 0.99)
        for i in (0, 360):
            self.assertLess(report["angles"][i]["other_mm2"], 1e-6)


if __name__ == "__main__":
    unittest.main()

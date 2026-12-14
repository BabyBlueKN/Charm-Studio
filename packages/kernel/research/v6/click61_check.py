"""V6.1 CAD audit: interference, entry, seating, floor gap, boss accuracy. Writes click61-audit.json."""
from math import hypot, pi
import json

import numpy as np
import cadquery as cq
from shapely.geometry import Polygon

from click61_fit import (P, ROOT, assembly, body, boss_profile, insert, spin, spring, stamp, tip)
from check import check_shape

OUT = ROOT/"docs/research/v6"


def section(shape, z):
    """Exact planar section of the boss as a polygon (outer wire)."""
    cut = shape.intersect(cq.Face.makePlane(80, 80, basePnt=(0, 0, z)))
    wire = max(cut.Faces(), key=lambda f: f.Area()).outerWire()
    pts = [wire.positionAt(t).toTuple()[:2] for t in np.linspace(0, 1, 4000, endpoint=False)]
    return Polygon(pts)


def audit(p):
    d = insert(p)
    data = {"revision": p.revision}
    s, post = stamp(p)
    core = body(p)
    free = assembly(core, p, 0.)
    seated = assembly(core, p, p.bias)
    data.update({name: check_shape(part) for name, part in [("stamp", s), ("handle_free", free)]})
    data["floor_gap_mm"] = round(p.depth-d, 4)
    data["insert_mm"] = round(d, 4)
    data["base_total_mm"] = round(d+p.plate, 4)
    data["base_diameter_mm"] = round(p.opening+2*p.land, 4)
    data["pilot_diameter_mm"] = round(p.opening-2*p.outerGap, 4)
    data["remaining_backing_mm"] = round(p.back-p.depth, 4)
    data["pad_tip_radius_mm"] = round(tip(p), 4)
    data["leaf_L_h_b_mm"] = [2*p.halfSpan, p.springWidth, round(d+p.springTop, 4)]
    data["stop_gap_mm"] = round(p.channelEnd-p.springY-p.springWidth, 4)
    data["wall_at_corner_mm"] = round(p.floor/2-p.footGap-hypot(p.halfSpan-p.corner, p.channelEnd-p.corner)-p.corner, 4)
    data["land_area_mm2"] = round(pi*((p.opening/2+p.land)**2-(p.opening/2)**2), 3)
    # The seat face must sit on a layer boundary of the handle profile (A1 PETG: 0.20 first layer, then 0.16),
    # or the slicer moves it and shifts both the floor gap and the pad contact on the cone.
    data["seat_layers"] = round((d-0.20)/0.16, 6)
    assert abs(data["seat_layers"]-round(data["seat_layers"])) < 1e-6
    assert data["wall_at_corner_mm"] > 1 and data["floor_gap_mm"] >= 0.54 and data["remaining_backing_mm"] >= 1.5
    # The unflexed handle overlaps the boss; the seated proxy does not, at either lock.
    data["unflexed_overlap_mm3"] = round(s.intersect(free).Volume(), 4)
    assert data["unflexed_overlap_mm3"] > 0
    for angle in (0, 90, 180, 270):
        assert s.intersect(spin(seated, angle)).Volume() < 1e-6
        # Lifting a seated handle meets the reverse cone: positive axial retention.
        assert s.intersect(spin(seated, angle).translate((0, 0, .05))).Volume() > 1e-6
    # Diagonal entry is clear with the springs free.
    data["entry_overlap_mm3"] = s.intersect(spin(free, 45)).Volume()
    assert data["entry_overlap_mm3"] < 1e-6
    # Leaf at the stop gap touches the wall; just short of it does not.
    stop = data["stop_gap_mm"]
    assert core.intersect(spring(p, stop+.03)).Volume() > 1e-5
    assert core.intersect(spring(p, stop-.01)).Volume() < 1e-6
    # Filleted B-rep boss against the exact design sections.
    dev = []
    for z in np.linspace(-p.depth+.05, -.05, 9):
        a, b = section(post, z), boss_profile(z, p)
        dev.append(a.symmetric_difference(b).area/a.length)
    data["boss_mean_deviation_mm"] = round(float(max(dev)), 5)
    assert data["boss_mean_deviation_mm"] < 0.005
    return data


if __name__ == "__main__":
    result = audit(P)
    (OUT/"click61-audit.json").write_text(json.dumps(result, indent=2)+"\n")
    print(json.dumps(result, indent=2))

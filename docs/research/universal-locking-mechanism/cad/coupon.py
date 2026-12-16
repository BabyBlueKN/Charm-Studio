"""Coupon 1: three short rings (a soft, a normal and a firm click) and one disc that fits all three.
The ring is the real cutter section, cut off at 8 mm; the disc is the 4 mm backing of a stamp without artwork.
Round 40 mm: the smallest size where three sites are on a tight curve. Writes coupons/ and data/coupon.json.

    <CadQuery python with trimesh> docs/research/universal-locking-mechanism/cad/coupon.py
"""
import json
import math

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np
import trimesh

from check_parts import Edge, needed
from figures import CUT, FIG, MOVE, STAMP, show
from parts import C, GAP, HERE, HOME, K, LIP, T0, T1, V, WALL, Click, notch_tool, put, vol

OUT = HERE/"coupons"
OUT.mkdir(exist_ok=True)
R, TOP = 20.0, 8.0
VARIANTS = [("soft", 1, .75), ("normal", 2, C["reach"]), ("firm", 3, 1.0)]
cyl = lambda r, z0, z1: cq.Solid.makeCylinder(r, z1 - z0, V(0, 0, z0))
cone = lambda r0, r1, z0, z1: cq.Solid.makeCone(r0, r1, z1 - z0, V(0, 0, z0))
_, stand, tilt = Edge(1/R).suit(Click)
sites = [dict(p=(R*math.cos(a), R*math.sin(a)), angle=math.degrees(a), hand=1) for a in (0, 2*math.pi/3, 4*math.pi/3)]


def save(shape, name):
    cq.exporters.export(cq.Workplane(shape), str(OUT/f"{name}.step"))
    cq.exporters.export(cq.Workplane(shape), str(OUT/f"{name}.stl"), tolerance=.01, angularTolerance=.1)
    m = trimesh.load(OUT/f"{name}.stl")
    assert shape.isValid() and len(shape.Solids()) == 1 and m.is_watertight, name
    b = m.bounds
    assert abs(b[0][2]) < 1e-6, f"{name} does not stand on the bed"
    return dict(volume_mm3=round(shape.Volume()), size_mm=[round(float(v), 2) for v in b[1] - b[0]], triangles=len(m.faces), watertight=True)


disc = cyl(R, 0, 4)
for s in sites:
    disc = disc.cut(put(notch_tool(), s))
disc = disc.clean()
report = dict(note="Calculated from the CAD. Nothing printed.", standoff=stand, lean=tilt, disc=save(disc, "coupon1-disc"))
views = []
for name, dots, reach in VARIANTS:
    p = dict(reach=reach)
    m = Click(stand, tilt, p)
    end = 2 - 1.5*(TOP - 4)/13
    ring = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + end, 4, TOP), cyl(R + LIP, 0, 2.5), cone(R + LIP, R + WALL, 2.5, 4))
    near = [(x, y) for x, y in Edge(1/R).wall_pts(T0, T1)]
    for s in sites:
        ring = ring.fuse(put(m.body(near), s))
    ring = ring.cut(cyl(R + GAP, -1, TOP + 1))
    for s in sites:
        for c in m.cuts():
            ring = ring.cut(put(c, s))
    for i in range(dots):      # one, two or three small holes through the lip say which ring it is
        a = math.radians(-48 + 7*(i - (dots - 1)/2))
        ring = ring.cut(cq.Solid.makeCylinder(.9, 6, V((R + WALL + 2.1)*math.cos(a), (R + WALL + 2.1)*math.sin(a), -1)))
    body = ring.clean()
    whole = body
    for s in sites:
        whole = whole.fuse(put(m.finger(), s))
    whole = whole.clean()
    cache, hit, bent, root = {}, 0., 0., 0.
    for h in np.arange(-5, 9.01, .1):
        q = needed(float(h), reach)
        q = round(math.ceil((q + (C["nubWidth"]/2*1.5*q/C["armLength"] + .14 if q else 0))*20)/20, 2)
        if q not in cache:
            cache[q] = [put(m.finger(q), s) for s in sites]
            # the root of the finger reaches 0.3 mm into the cutter on purpose; that is what it overlaps at rest
            bent = max(bent, *(vol(f, body) for f in cache[q]))
            if not q:
                root = bent
        d = disc.translate(V(0, 0, float(h)))
        hit = max(hit, vol(d, body), *(vol(d, f) for f in cache[q]))
    report[name] = dict(marks=dots, reach=reach, engagement=round(reach - GAP, 2), root_strain_pct=round(150*C["arm"]*(reach - GAP)/C["armLength"]**2, 2), **save(whole, f"coupon1-ring-{dots}-{name}"),
                        at_home_overlap=round(vol(disc.translate(V(0, 0, HOME)), whole), 4), stamp_passing_overlap=round(hit, 4), bent_finger_extra_overlap=round(bent - root, 4))
    views.append((whole, name))
    print(name, report[name], flush=True)
(HERE/"data/coupon.json").write_text(json.dumps(report, indent=2) + "\n", newline="\n")
fig = plt.figure(figsize=(15, 5.6))
show(fig.add_subplot(121), [(views[1][0], CUT, (0, 0, 0)), (disc, STAMP, (0, 0, 14))], ((-.5, -.9, -1.0), (0, 0, -1)), "Ring 2 (normal) and the disc, as you would join them", zoom=1.25)
show(fig.add_subplot(122), [(views[1][0], CUT, (0, 0, 0)), (disc, STAMP, (0, 0, HOME))], ((-.5, -.9, -1.3), (0, 0, -1)), "The disc clicked in: its back sits 0.2 mm below the rim", zoom=1.25)
fig.subplots_adjust(0, 0, 1, .94, .01)
fig.savefig(FIG/"coupon1.png", dpi=120)

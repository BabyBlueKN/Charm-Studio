"""Test plate 9: one short piece of cutter rim with one opening, and lock modules with three gaps. It fits the discs of plates 5 to 8.
Writes coupons/coupon9-*.stl/.step, data/coupon9.json and figures/coupon9.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/module_coupon.py
"""
import json
import math

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np

import module as m
from figures import CUT, FIG, MOVE, STAMP, show
from parts import GAP, HERE, HOME, V, WALL, put, slab, vol
from thumb import notch

OUT = HERE/"coupons"
R, TOP, LIP = 22.5, 8.0, WALL + m.B["lipExtension"]
KINDS = dict(a=.2, b=.25, c=.3)          # marks: one, two, three dimples


def save(s, name):
    cq.exporters.export(cq.Workplane(obj=s), str(OUT/f"{name}.step"))
    cq.exporters.export(cq.Workplane(obj=s), str(OUT/f"{name}.stl"), tolerance=.01, angularTolerance=.1)
    f = OUT/f"{name}.step"          # no time stamp in the file
    import re
    f.write_text(re.sub(r"(FILE_NAME\('[^']*',)'[^']*'", r"\1'2026-12-17T00:00:00'", f.read_text()), newline="\n")
    b = s.BoundingBox()
    return dict(size=[round(v, 2) for v in (b.xlen, b.ylen, b.zlen)], volume_mm3=round(s.Volume(), 1), one_solid=bool(s.isValid() and len(s.Solids()) == 1))


def rim():
    cyl = lambda r, a, b: cq.Solid.makeCylinder(r, b - a, V(0, 0, a))
    cone = lambda r0, r1, a, b: cq.Solid.makeCone(r0, r1, b - a, V(0, 0, a))
    ring = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + 2 - 1.5*(TOP - 4)/13, 4, TOP), cyl(R + LIP, 0, 2.5), cone(R + LIP, R + WALL, 2.5, 4))
    so, site = m.Socket(), dict(p=(R, 0), angle=0)
    wall = [((R + WALL)*math.cos(a) - R - .8, (R + WALL)*math.sin(a)) for a in np.linspace(-.35, .35, 41)]
    ring = ring.fuse(put(so.body(wall), site)).cut(cyl(R + GAP, -1, TOP + 1))
    for c in so.cuts():
        ring = ring.cut(put(c, site))
    a = math.radians(38)
    return ring.intersect(slab([(0, 0), (60, -60*math.tan(a)), (60, 60*math.tan(a))], -1, 20)).clean()


if __name__ == "__main__":
    ring, site = rim(), dict(p=(R, 0), angle=0)
    disc = cq.Solid.makeCylinder(R, 4)
    for q in range(4):
        disc = disc.cut(put(notch(), dict(p=(R*math.cos(q*math.pi/2), R*math.sin(q*math.pi/2)), angle=90*q)))
    home = disc.translate(V(0, 0, HOME))
    f = m.frame()
    res = dict(note="Calculated from the CAD. Nothing printed.", rim=save(ring, "coupon9-rim"), modules={})
    for i, (k, g) in enumerate(KINDS.items()):
        s = m.slider(g, marks=i + 1).translate(V(m.PRINTED, 0, 0))
        both = cq.Compound.makeCompound([f, s])
        res["modules"][k] = dict(gap_at_the_spine_mm=g, smallest_gap_mm=round(s.distance(f), 3), overlap_mm3=round(vol(s, f), 4), **save(both.translate(V(-7, 0, 0)), f"coupon9-module-{k}"), slider_one_solid=bool(s.isValid() and len(s.Solids()) == 1))
    F, shut, away = (put(x, site) for x in (m.seat(f), m.bolt(0), m.bolt(m.TRAVEL)))
    res.update(module_in_rim_mm3=round(sum(vol(x, ring) for x in (F, shut, away)), 4), nose_in_disc_mm3=round(vol(shut, home), 4), open_in_disc_path_mm3=round(vol(away, cq.Solid.makeCylinder(R + GAP, 30, V(0, 0, -9))), 4))
    print(json.dumps(res, indent=1))
    (HERE/"data/coupon9.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    fig, at, gold = plt.figure(figsize=(16, 5.4)), (0, 0, 0), "#d9b04e"
    hand, blade = ((.9, -.6, -1.3), (0, 0, -1)), ((1.0, -.6, 1.3), (0, 0, 1))
    show(fig.add_subplot(131), [(ring, CUT, at), (F, gold, at), (away, MOVE, at)], hand, "Open", zoom=1.2)
    show(fig.add_subplot(132), [(ring, CUT, at), (F, gold, at), (shut, MOVE, at), (home, STAMP, at)], hand, "Shut, with a disc you already have", zoom=1.2)
    show(fig.add_subplot(133), [(ring, CUT, at), (F, gold, at), (shut, MOVE, at)], blade, "From the blade side", zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .94, .01)
    fig.savefig(FIG/"coupon9.png", dpi=110)

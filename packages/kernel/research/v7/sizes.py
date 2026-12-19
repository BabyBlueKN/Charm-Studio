"""Handle V7.1 in other sizes (owner, 2026-12-16): whole millimetres, Ø15 stays the released part.

The grip, its hole and the crown scale with the diameter. Everything that decides the fit does not: the 2.5 mm
recess, the lug and tab heights, the ramps, the ribs and every clearance keep the millimetres of the print-tested
Ø15 part, so a size is never a scaled copy. Angles stay too, so the sideways room of a lug in its window follows
the diameter (0.38 mm at Ø15); that room sets the smallest size.

  python sizes.py          audit every size, write docs/research/v7/sizes-audit.json
  python sizes.py compile  also write the missing packages/kernel/src/occt/sizes/v71-<mm>.json
"""
import copy, json, math, os, sys
from io import BytesIO
from types import SimpleNamespace

os.environ["WEDGE"] = "v7.1"
import cadquery as cq  # noqa: E402
import wedge as w  # noqa: E402

R = json.loads((w.ROOT/"packages/defaults/research/v7.1-sizes.json").read_text())
B = w.P


def sized(d):
    p, k = copy.deepcopy(B), d/(2*B.radius)
    p.radius = d/2
    for name in ("coneIn", "stub", "lugOut"):
        setattr(p, name, p.radius - (B.radius - getattr(B, name)))
    p.k, p.coupon = k, d + 17
    return p


def grip(p):
    g = w.m6.grip(SimpleNamespace(**{**vars(B.grip), "plate": 0})).scale(p.k).translate((0, 0, p.edge))
    return g.intersect(cq.Solid.makeCylinder(p.radius - 0.02, 80, cq.Vector(0, 0, 0)))


def handle_use(p):
    """wedge.handle_use with the crown scaled; the same faces at Ø15."""
    z_c, top = -(p.radius - p.coneIn), 2.0*p.k
    base = w.rev([(0, p.lugBottom), (p.stub, p.lugBottom), (p.stub, z_c), (p.coneIn, z_c), (p.radius, 0), (p.radius, p.edge),
                  (top, p.edge + (p.radius - top)*p.topSlope), (0, p.topCentre*p.k)])
    parts = [w.sector(0, p.lugOut, c - p.lugHalfDeg, c + p.lugHalfDeg, p.lugBottom, p.lugTop) for c in w.LUGS]
    for c in w.LUGS:
        for off in (-p.ribOffsetDeg, p.ribOffsetDeg):
            f = cq.Wire.makePolygon([cq.Vector(-p.ribBase/2, p.stub + 0.05, p.lugTop), cq.Vector(p.ribBase/2, p.stub + 0.05, p.lugTop),
                                     cq.Vector(0, p.stub + 0.05, p.lugTop + p.rib)], close=True)
            rib = cq.Solid.extrudeLinear(cq.Face.makeFromWires(f), cq.Vector(0, p.lugOut - 0.15 - p.stub - 0.05, 0))
            parts.append(rib.rotate(cq.Vector(0, 0, 0), cq.Vector(0, 0, 1), c + off - 90))
    return base.fuse(*parts, grip(p)).clean()


def brep(part):
    assert part.isValid() and len(part.Solids()) == 1
    data = BytesIO()
    part.Solids()[0].exportBrep(data)
    return data.getvalue().decode("ascii")


def audit(d):
    p = sized(d)
    h, rec, st = handle_use(p), w.recess(p), w.stamp(p)
    part, tool = h.translate((0, 0, -p.lugBottom)), rec.rotate((0, 0, 0), (1, 0, 0), 180)
    flat = h.intersect(cq.Solid.makeCylinder(p.radius + 1, 80, cq.Vector(0, 0, 0))).clean()
    over = {a: round(w.turned(h, a).intersect(st).Volume(), 4) for a in (45, 0, 90)}
    removed = rec.intersect(cq.Solid.makeCylinder(p.coupon/2, p.back, cq.Vector(0, 0, -p.back)))
    box, fb, rb = part.BoundingBox(), flat.BoundingBox(), removed.BoundingBox()
    row = dict(size_mm=d, valid=all(s.isValid() and len(s.Solids()) == 1 for s in (part, tool, flat, st)),
               handle_width_mm=round(max(box.xlen, box.ylen), 4), handle_height_mm=round(box.zlen, 4), above_stamp_mm=round(fb.zmax, 4),
               recess_diameter_mm=round(max(rb.xlen, rb.ylen), 4), recess_depth_mm=round(rb.zlen, 4),
               lug_side_room_mm=round(p.lugOut*math.radians(p.windowHalfDeg - p.lugHalfDeg), 3),
               thinnest_grip_mm=round(2*B.grip.neck*p.k, 3), overlap_mm3_by_angle={str(a): v for a, v in over.items()},
               handle_mm3=round(part.Volume(), 3), flat_mm3=round(flat.Volume(), 3), recess_mm3=round(removed.Volume(), 3))
    assert row["valid"] and abs(row["recess_diameter_mm"] - d) < 1e-3 and abs(row["recess_depth_mm"] - p.depth) < 1e-3
    assert abs(row["handle_width_mm"] - d) < 1e-3 and over[45] == 0 and 0.05 < over[0] < 0.2 and abs(over[0] - over[90]) < 1e-3
    assert row["lug_side_room_mm"] >= 0.29
    if d == 2*B.radius:  # Ø15 is the released part, not this file's copy of it
        for mine, released in ((part, w.handle()), (tool, w.tool()), (flat, w.handle_flat())):
            assert mine.cut(released).Volume() + released.cut(mine).Volume() < 1e-3
    return row, part, tool


rows = []
for d in range(R["min"], R["max"] + 1):
    row, part, tool = audit(d)
    rows.append(row)
    target = w.ROOT/f"packages/kernel/src/occt/sizes/v71-{d}.json"
    if "compile" in sys.argv[1:] and d != 2*B.radius and not target.exists():  # a released file is never rewritten
        target.parent.mkdir(exist_ok=True)
        target.write_text(json.dumps(dict(revision="V7.1", sizeMm=d, handle=brep(part), tool=brep(tool)), indent=2) + "\n", newline="\n")
    print(row, flush=True)
(w.ROOT/"docs/research/v7/sizes-audit.json").write_text(json.dumps(dict(
    revision="V7.1", sizes=rows, note="CAD only. Only the Ø15 recess fit was print tested; no other size has been printed."), indent=2) + "\n", newline="\n")

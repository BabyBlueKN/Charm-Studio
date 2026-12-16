"""Test pieces for a V7 handle that clicks: the V7 wedge (tight fit) plus two sprung nubs on the handle that
snap past a ridge in the stamp recess. Research only; the V7 standard and its parts are unchanged.

Use frame of ../v7/wedge.py (z = 0 rear face, +Z seen from behind, grip along X at the lock). The recess is the
tight V7 recess turned 90 degrees, so the lugs sit under the grip ends and a clockwise turn locks. Enter with the
handle at +45, turn clockwise to 0. The arms run beside the grip, where the base is thin. Turning the other way
gives the V7 vertical lock without the click.

  python packages/kernel/research/durability/click.py [output folder]     writes STL and STEP
"""
import json, math, sys
from pathlib import Path
from types import SimpleNamespace

import cadquery as cq

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/"v7"))
from wedge import P, grip, recess, rev, sector  # noqa: E402

C = json.loads((HERE/"click.json").read_text(), object_hook=lambda d: SimpleNamespace(**d))
TIGHT = SimpleNamespace(**{**vars(P), "tabUnder": P.tabUnder + C.tabShift})
Z_CONE = -(P.radius - P.coneIn)
TOP = -P.lugBottom                       # 2.12: the handle's bed is this far below the rear face
pair = lambda make: make(0).fuse(make(180))
polar = lambda r, deg: (r*math.cos(math.radians(deg)), r*math.sin(math.radians(deg)))
spin = lambda s, deg: s.rotate(cq.Vector(), cq.Vector(0, 0, 1), deg)


def prism(points, z0, z1):
    return cq.Workplane("XY", origin=(0, 0, z0)).polyline([polar(*p) for p in points]).close().extrude(z1 - z0).val()


def arc(r, a, b, n=10):
    return [(r, a + (b - a)*k/n) for k in range(n + 1)]


def deg(mm, r):
    return math.degrees(mm/r)


def run(height, flank):
    return height/math.tan(math.radians(flank))


def mid(size):
    """Radius halfway through the overlap of nub and ridge, where the holding flanks meet."""
    return (C.nub.radius + getattr(C.ridgeRadius, size))/2


def ridge(size, extra=0):
    """Stamp ridge on one stop block, below the mouth's cone (which continues at 45 degrees onto it)."""
    r, g = getattr(C.ridgeRadius, size), C.ridge
    base, m = P.coneIn + 0.3, mid("normal")  # the block's face is at coneIn + 0.05; overlap it for a clean union
    foot = P.coneIn + 0.05
    a = g.holdDeg + deg(run(m - r, g.holdFlankDeg), m)
    b = a + deg(g.flatMm, r)
    c0, c1 = a - deg(run(foot - r, g.holdFlankDeg), foot), b + deg(run(foot - r, g.leadFlankDeg), foot)
    s = prism([(base, c0 + extra)] + [(foot, c0 + extra)] + arc(r, a + extra, b + extra) + [(foot, c1 + extra), (base, c1 + extra)], -P.depth - 0.1, 0.5)
    bowl = rev([(0, 0.6), (P.radius + 0.6, 0.6), (P.radius, 0), (P.radius - 2, -2), (0, -2)])
    return s.cut(bowl)


def click_recess(size):
    void = spin(recess(TIGHT), 90)
    return void.cut(pair(lambda k: ridge(size, k))).clean()


def disc(size, diameter=23.0):
    """Printable disc: mouth on the bed, notches for identification."""
    s = cq.Solid.makeCylinder(diameter/2, P.back, cq.Vector(0, 0, -P.back)).cut(click_recess(size)).clean()
    n = getattr(C.notches, size)
    for k in range(n):
        a = 180 + (k - (n - 1)/2)*12
        cut = cq.Solid.makeBox(1.2, 0.8, P.back + 1, cq.Vector(-0.6, -0.4, -P.back - 0.5))
        s = s.cut(spin(cut, a).translate((*polar(diameter/2, a), 0)))
    return s.clean()


def nub(extra=0):
    n, m = C.nub, mid("normal")
    hold = C.ridge.holdDeg + deg(C.lockOverlapMm, m)                         # flank angle at the meeting radius
    b = hold - deg(run(n.radius - m, n.holdFlankDeg), m)
    a = b - deg(n.flatMm, n.radius)
    inner = C.stub - 0.3
    d1, d0 = hold + deg(run(m - C.stub, n.holdFlankDeg), C.stub), a - deg(run(n.radius - C.stub, n.leadFlankDeg), C.stub)
    d1 = min(d1, C.tipDeg)
    return prism([(inner, d0 + extra), (C.stub, d0 + extra)] + arc(n.radius, a + extra, b + extra) + [(C.stub, d1 + extra), (inner, d1 + extra)], P.lugBottom, -0.6)


def click_handle():
    """In the use frame, at the horizontal lock."""
    base = rev([(0, P.lugBottom), (P.stub, P.lugBottom), (P.stub, Z_CONE), (P.coneIn, Z_CONE), (P.radius, 0), (P.radius, P.edge),
                (2.0, P.edge + (P.radius - 2.0)*P.topSlope), (0, P.topCentre)])
    # Beside the lugs the stub is slimmer (it passes the ridges) and its seat stands back, so the arms move freely.
    out, z_s = P.radius - C.seatRelief, C.stub - (P.radius - C.seatRelief)
    shave = rev([(C.stub, P.lugBottom - 1), (C.stub, z_s), (out, 0), (P.radius + 1, 0), (P.radius + 1, P.lugBottom - 1)])
    a0, a1 = C.stubSpanDeg
    base = base.cut(pair(lambda k: shave.intersect(sector(0, P.radius + 2, a0 + k, a1 + k, P.lugBottom - 2, 1))))
    parts = [sector(0, P.lugOut, k - P.lugHalfDeg, k + P.lugHalfDeg, P.lugBottom, P.lugTop) for k in (0, 180)]
    for k in (0, 180):
        for off in (-P.ribOffsetDeg, P.ribOffsetDeg):
            w = cq.Wire.makePolygon([cq.Vector(-P.ribBase/2, P.stub + 0.05, P.lugTop), cq.Vector(P.ribBase/2, P.stub + 0.05, P.lugTop),
                                     cq.Vector(0, P.stub + 0.05, P.lugTop + P.rib)], close=True)
            rib = cq.Solid.extrudeLinear(cq.Face.makeFromWires(w), cq.Vector(0, P.lugOut - 0.15 - P.stub - 0.05, 0))
            parts.append(spin(rib, k + off - 90))
    s = base.fuse(*parts, grip(P)).clean()
    q, top = C.slit, 6.0
    centre = (q.inner + q.outer)/2
    for k in (0, 180):
        s = s.cut(sector(q.inner, q.outer, q.rootDeg + k, C.endGapDeg + k, P.lugBottom - 1, top),
                  sector(q.inner, P.radius + 1, C.tipDeg + k, C.endGapDeg + k, P.lugBottom - 1, top),
                  cq.Solid.makeCylinder(q.endRadius, top + 4, cq.Vector(*polar(centre, q.rootDeg + k), -4)))
    return s.fuse(nub(0), nub(180)).clean()


def printable(part):
    return part.translate((0, 0, TOP))


def flipped(part):
    return part.rotate(cq.Vector(), cq.Vector(1, 0, 0), 180)


def save(part, path):
    assert part.isValid() and len(part.Solids()) == 1, path
    cq.exporters.export(part, f"{path}.stl", tolerance=0.005, angularTolerance=0.05)
    cq.exporters.export(part, f"{path}.step")
    b = part.BoundingBox()
    return dict(volume_mm3=round(part.Volume(), 2), size_mm=[round(v, 2) for v in (b.xlen, b.ylen, b.zlen)], z_min=round(b.zmin, 4))


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else HERE.parents[3]/"docs/research/v7/durability")
    out.mkdir(parents=True, exist_ok=True)
    print("handle", save(printable(click_handle()), out/"click_handle_PETG"))
    for size in ("normal", "firm"):
        print(size, save(flipped(disc(size)), out/f"click_disc_{size}_PLA"))

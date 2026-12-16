"""Handle V7 WedgeLock geometry. Use frame: z = 0 is the stamp's rear face, the stamp lies at z < 0,
the handle above. Angles in degrees about +Z seen from behind the stamp; the grip runs along X.

Stamp recess (at most Ø15 x 2.5 deep, keeping the 1.5 mm web): a 45 degree countersunk mouth, two tabs
with two entry windows at 135/315 degrees, and under each tab two linear ramps that thicken the tab
from each window edge down to a stop block. Handle: a solid stub with two lugs at 90/270 degrees, each
carrying two triangular crush ribs. Enter on the diagonal (handle at 45 degrees) and turn 45 degrees
either way: to 0 (horizontal, grip along X) or to 90 (vertical). The ribs meet the ramps part-way and
crush progressively until the lug reaches its stop, so the clamp rises all the way to 45 degrees.
"""
import json, math, os, sys
from pathlib import Path
from types import SimpleNamespace

import cadquery as cq

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT/"packages/kernel/research/v6"))
import model as m6  # noqa: E402  (V6 grip profile, unchanged)

# WEDGE=v7.1 selects the V7.1 recess (tab underside 0.10 lower, same handle). The default stays V7 for the coupons and the click study.
NAME = os.environ.get("WEDGE", "v7")
P = json.loads((ROOT/f"packages/defaults/research/{NAME}-wedge.json").read_text(), object_hook=lambda d: SimpleNamespace(**d))
# The four ramps, (window edge, stop face): lugs reach the stops at 0/90 (one lug) and 180/270 (the other).
s0, s1 = P.stopDeg
RAMPS = [(135 - P.windowHalfDeg, s1), (-45 + P.windowHalfDeg, s0), (135 + P.windowHalfDeg, 180 + s0), (315 - P.windowHalfDeg, 180 + s1)]
WINDOWS = (135, 315)
LUGS = (90, 270)


def rev(pts):
    return cq.Workplane("XZ").polyline(pts).close().revolve(360, (0, 0, 0), (0, 1, 0)).val()


def sector(r0, r1, a0, a1, z0, z1):
    ring = cq.Solid.makeCylinder(r1, z1 - z0, cq.Vector(0, 0, z0))
    if r0 > 0:
        ring = ring.cut(cq.Solid.makeCylinder(r0, z1 - z0, cq.Vector(0, 0, z0)))
    a0r, a1r, big = math.radians(a0), math.radians(a1), 3 * r1
    pts = [(0, 0)] + [(big*math.cos(a0r + (a1r - a0r)*k/16), big*math.sin(a0r + (a1r - a0r)*k/16)) for k in range(17)]
    return ring.intersect(cq.Workplane("XY", origin=(0, 0, z0 - 1)).polyline(pts).close().extrude(z1 - z0 + 2).val())


def ramp_depth(theta, p=P):
    """Added tab thickness at theta: 0 at the window edge, p.ramp at the stop."""
    for a, b in RAMPS:
        lo, hi = min(a, b), max(a, b)
        t = ((theta - lo) % 360) + lo
        if lo <= t <= hi:
            return p.ramp*abs(t - a)/abs(b - a)
    return 0.0


def ramp(a, b, p=P):
    """Tab material between the tab underside and a helicoid falling p.ramp from angle a to angle b:
    a block split by a ruled helical face (exact, so the mesh stays watertight)."""
    span, ext = abs(b - a), 3.0
    pitch, lo, left = p.ramp*360/span, p.tabUnder - p.ramp, a < b
    z0, turn = lo - p.ramp*ext/span, span + 2*ext
    hx = lambda r: cq.Wire.makeHelix(pitch, pitch*turn/360, r, center=cq.Vector(0, 0, z0), lefthand=left).Edges()[0]
    face = cq.Face.makeRuledSurface(hx(p.coneIn - 0.1), hx(p.radius + 0.2))
    face = face.rotate(cq.Vector(0, 0, 0), cq.Vector(0, 0, 1), b + ext if left else b - ext)
    block = sector(p.coneIn + 0.05, p.radius + 0.1, min(a, b), max(a, b), lo - 0.01, p.tabUnder + 0.01)
    return max(block.split(face).Solids(), key=lambda s: s.Center().z)


def recess(p=P):
    """The material removed from the stamp (use frame). Ramps and stops start 0.05 outboard of the tab tip,
    a real step that keeps the B-rep free of sliver faces (watertight meshes)."""
    z_c = -(p.radius - p.coneIn)
    void = rev([(0, 0.5), (p.radius + 0.5, 0.5), (p.coneIn, z_c), (p.coneIn, p.tabUnder), (p.radius, p.tabUnder),
                (p.radius, -p.depth), (0, -p.depth)])
    for c in WINDOWS:
        void = void.fuse(sector(0, p.radius, c - p.windowHalfDeg, c + p.windowHalfDeg, -p.depth, 0.5))
    keep = [sector(p.coneIn + 0.05, p.radius + 0.1, s0 + k, s1 + k, -p.depth - 0.1, p.tabUnder + 0.01) for k in (0, 180)]
    keep += [ramp(a, b, p) for a, b in RAMPS]
    # Fuse the kept tab material first: cutting an unfused compound left an internal face where each ramp
    # meets its stop block (same shape, but a non-manifold mesh edge in exported STLs).
    return void.cut(keep[0].fuse(*keep[1:]).clean()).clean()


def stamp(p=P):
    disc = cq.Solid.makeCylinder(p.coupon/2, p.back, cq.Vector(0, 0, -p.back))
    return disc.cut(recess(p)).clean()


def grip(p=P):
    g = SimpleNamespace(**{**vars(p.grip), "plate": p.edge})
    return m6.grip(g).intersect(cq.Solid.makeCylinder(p.radius - 0.02, 40, cq.Vector(0, 0, 0)))


def handle_use(p=P):
    """Handle in the use frame, at the horizontal lock (grip along X)."""
    z_c = -(p.radius - p.coneIn)
    base = rev([(0, p.lugBottom), (p.stub, p.lugBottom), (p.stub, z_c), (p.coneIn, z_c), (p.radius, 0), (p.radius, p.edge),
                (2.0, p.edge + (p.radius - 2.0)*p.topSlope), (0, p.topCentre)])
    parts = [sector(0, p.lugOut, c - p.lugHalfDeg, c + p.lugHalfDeg, p.lugBottom, p.lugTop) for c in LUGS]
    for c in LUGS:
        for off in (-p.ribOffsetDeg, p.ribOffsetDeg):  # a rib near each lug edge, so both turn directions tighten
            w = cq.Wire.makePolygon([cq.Vector(-p.ribBase/2, p.stub + 0.05, p.lugTop), cq.Vector(p.ribBase/2, p.stub + 0.05, p.lugTop),
                                     cq.Vector(0, p.stub + 0.05, p.lugTop + p.rib)], close=True)
            rib = cq.Solid.extrudeLinear(cq.Face.makeFromWires(w), cq.Vector(0, p.lugOut - 0.15 - p.stub - 0.05, 0))
            parts.append(rib.rotate(cq.Vector(0, 0, 0), cq.Vector(0, 0, 1), c + off - 90))
    return base.fuse(*parts, grip(p)).clean()


def handle(p=P):
    """App frame: upright, lug bottoms on the bed at z = 0."""
    return handle_use(p).translate((0, 0, -p.lugBottom))


def handle_flat(p=P):
    """V7.1F, for a stamp with no recess: the same handle cut off at the stamp's back face (z = 0), so its
    flat Ø15 base is glued on and the grip stands exactly as high as on the recessed one."""
    above = cq.Solid.makeCylinder(p.radius + 1, 40, cq.Vector(0, 0, 0))
    return handle_use(p).intersect(above).clean()


def tool(p=P):
    """Recess cutter in the app's stamp frame (rear face down after the flip, as for V6)."""
    return recess(p).rotate((0, 0, 0), (1, 0, 0), 180)


def turned(shape, deg):
    return shape.rotate(cq.Vector(0, 0, 0), cq.Vector(0, 0, 1), deg)


def clamp(phi, e=0.0, p=P, direction=-1):
    """Estimated clamp (N) after turning phi degrees from the entry (handle at 45 degrees).
    direction -1 turns to horizontal (handle 0), +1 to vertical (handle 90). e: extra axial play from
    print error (positive = looser). Each rib crushes like a 0.8-wide triangle on a 0.7 mm radial line:
    about 55 MPa x (2 x crush) x 0.7 mm, i.e. ribCrushNPerMm per mm of crush."""
    clear = p.tabUnder - (p.lugTop + p.rib)
    total, bottomed = 0.0, False
    for c in LUGS:
        for off in (-p.ribOffsetDeg, p.ribOffsetDeg):
            th = c + 45 + direction*phi + off
            delta = ramp_depth(th) - clear - e
            bottomed |= delta > p.rib
            total += p.clampModel.ribCrushNPerMm*min(max(delta, 0.0), p.rib)
    return total, bottomed

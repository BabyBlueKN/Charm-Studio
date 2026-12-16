"""DuoLock geometry, R23.5 section 3. Numbers: packages/defaults/research/duolock.json.

Assembly frame (the R23.3 source's): X points from the cutter into the stamp, Z points away from the dough.
z = 0 is the cutter's pressing face, the stamp's edge is x = 5 and its rear face z = -1.95. The lever turns
about x = -1.7: along +X at 0 degrees (locked), along +Y at 90 (parked).

App frame: both the stamp and the cutter print with the rear / pressing face on the bed and +Z towards the
dough, so a part is turned 180 degrees about X. `tool()` has its origin on the stamp's edge at the rear face.
"""
import json
import math
from pathlib import Path
from types import SimpleNamespace

import cadquery as cq

ROOT = Path(__file__).resolve().parents[4]
P = json.loads((ROOT/"packages/defaults/research/duolock.json").read_text(), object_hook=lambda d: SimpleNamespace(**d))
PIVOT = P.pivotX
DIMPLE = P.pivotX + P.dimpleRadius
V = cq.Vector


def cyl(d, z0, z1, x=0.0, y=0.0):
    return cq.Solid.makeCylinder(d/2, z1 - z0, V(x, y, z0))


def cone(d0, d1, z0, z1, x=0.0, y=0.0):
    return cq.Solid.makeCone(d0/2, d1/2, z1 - z0, V(x, y, z0))


def box(x0, x1, y0, y1, z0, z1):
    return cq.Solid.makeBox(x1 - x0, y1 - y0, z1 - z0, V(x0, y0, z0))


def along_x(x0, length, pts):
    """Extrude a (y, z) profile along +X."""
    return cq.Workplane("YZ", origin=(x0, 0, 0)).polyline(pts).close().extrude(length).val()


def polar(r, deg):
    return PIVOT + r*math.cos(math.radians(deg)), r*math.sin(math.radians(deg))


def stadium(xa, da, xb, db, z0, z1, y=0.0):
    """Hull of two circles on a line parallel to X."""
    a, b = da/2, db/2
    s = (a - b)/(xb - xa)
    c = math.sqrt(1 - s*s)
    w = (cq.Workplane("XY", origin=(0, 0, z0)).moveTo(xa + a*s, y + a*c).lineTo(xb + b*s, y + b*c)
         .threePointArc((xb + b, y), (xb + b*s, y - b*c)).lineTo(xa + a*s, y - a*c)
         .threePointArc((xa - a, y), (xa + a*s, y + a*c)).close())
    return w.extrude(z1 - z0).val()


# ---- lever -----------------------------------------------------------------------------------------------
def lever_body():
    v = P.lever
    z0, z1 = v.underside, v.underside + v.thickness
    arm = stadium(PIVOT, v.hub, PIVOT + v.shoulder, v.arm, z0, z1)
    tip = DIMPLE + v.pastDimple + v.finger - v.arm/2
    arm = arm.fuse(stadium(PIVOT + v.shoulder, v.arm, tip, v.arm, z0, z1), cone(v.boss, v.bossTop, v.bossBottom, z0, PIVOT))
    return arm.cut(cyl(v.bore, v.bossBottom - 1, z1 + 1, PIVOT)).clean()


def dimple():
    v = P.lever
    return cone(v.dimpleTip, v.dimple, v.underside - v.dimpleHeight, v.underside, DIMPLE)


def lever():
    return lever_body().fuse(dimple()).clean()


# ---- split pin and clip ------------------------------------------------------------------------------------
def rod():
    p = P.pin
    z = [p.headUnderside + p.headHeight, p.headUnderside]
    z += [z[1] - p.shaftLength]
    z += [z[2] - p.grooveLength]
    z += [z[3] - p.shoulderLength]
    z += [z[4] - p.taperLength]
    r = [p.head/2, p.shaft/2, p.groove/2, p.shoulder/2, p.tip/2]
    pts = [(0, z[0]), (r[0], z[0]), (r[0], z[1]), (r[1], z[1]), (r[1], z[2]), (r[2], z[2]), (r[2], z[3]), (r[3], z[3]),
           (r[3], z[4]), (r[4], z[5]), (0, z[5])]
    return cq.Workplane("XZ").polyline(pts).close().revolve(360, (0, 0, 0), (0, 1, 0)).val().translate(V(PIVOT, 0, 0))


def half(side=1):
    y = (0, 10) if side > 0 else (-10, 0)
    return rod().intersect(box(PIVOT - 10, PIVOT + 10, *y, -10, 10)).clean()


def clip_flat():
    c = P.clip
    r0, r1, t = c.inside/2, c.outside/2, c.thickness
    a = math.radians((360 - c.wrapDeg)/2)
    at = lambda r, q: (r*math.cos(q), r*math.sin(q))
    w = (cq.Workplane("XY").moveTo(*at(r0, a)).lineTo(*at(r1, a)).threePointArc((-r1, 0), at(r1, -a))
         .lineTo(*at(r0, -a)).threePointArc((-r0, 0), at(r0, a)).close().extrude(t))
    return w.edges("|Z").fillet(c.round).val()


def clip():
    """Clip in place: its opening faces the cutter wall, so it is pushed on from outside the ear."""
    top = -P.ear.thickness - P.clip.earGap
    return clip_flat().translate(V(PIVOT, 0, top - P.clip.thickness))


# ---- receiver and groove ------------------------------------------------------------------------------------
def rail_profile(neck, head, depth, join, g=P.groove):
    z = P.stampRearZ
    return [(-neck/2, z + join), (neck/2, z + join), (neck/2, z - g.shoulderStart), (head/2, z - g.shoulderEnd), (head/2, z - depth),
            (-head/2, z - depth), (-head/2, z - g.shoulderEnd), (-neck/2, z - g.shoulderStart)]


def cam():
    """Where the dimple runs in the lower jaw: an arc at camFloor, deepening over camRampDeg to a Ø4.15 seat at 0."""
    r = P.receiver
    w, top, big = r.camWidth, 1.4, 40
    ring = cyl(2*P.dimpleRadius + w, r.camFloor, top).cut(cyl(2*P.dimpleRadius - w, r.camFloor, top)).translate(V(PIVOT, 0, 0))
    wedge = [(PIVOT, 0)] + [polar(big, r.camToDeg*k/8) for k in range(9)]
    arc = ring.intersect(cq.Workplane("XY", origin=(0, 0, r.camFloor - 1)).polyline(wedge).close().extrude(4).val())
    bx, by = polar(P.dimpleRadius, r.camRampDeg)
    run, rise = math.hypot(bx - DIMPLE, by), r.camFloor - r.camSeat
    shear = cq.Solid.extrudeLinear(cq.Wire.makeCircle(w/2, V(DIMPLE, 0, r.camSeat), V(0, 0, 1)), [], V(bx - DIMPLE, by, rise))
    slab = cq.Workplane("XZ", origin=(0, w/2, 0)).polyline([(0, r.camSeat), (run, r.camFloor), (run, top), (0, top)]).close().extrude(w).val()
    slab = slab.rotate(V(0, 0, 0), V(0, 0, 1), math.degrees(math.atan2(by, bx - DIMPLE))).translate(V(DIMPLE, 0, 0))
    return cyl(w, r.camSeat, top, DIMPLE).fuse(arc, shear, slab, cyl(w, r.camFloor, top, bx, by),
                                               cyl(w, r.camFloor, top, *polar(P.dimpleRadius, r.camToDeg)))


def receiver(track=True):
    r, l, z = P.receiver, P.rail, P.stampRearZ
    x0, y0 = getattr(r, "from"), r.side
    y1 = y0 + r.width
    end = x0 + l.length
    body = box(x0, end, y0, y1, z, r.lower).fuse(
        box(x0, x0 + r.jawLength, y0, y0 + r.wall, r.lower - 0.05, r.ceiling + r.roof),
        box(x0, x0 + r.jawLength, y0, y1, r.ceiling, r.ceiling + r.roof))
    rail = along_x(x0, l.length, rail_profile(l.neck, l.head, l.depth, 0.05))
    plan = [(x0 - 1, -l.leadWidth/2), (end - l.leadLength, -l.leadWidth/2), (end, -l.leadTip/2), (end, l.leadTip/2),
            (end - l.leadLength, l.leadWidth/2), (x0 - 1, l.leadWidth/2)]
    rail = rail.intersect(cq.Workplane("XY", origin=(0, 0, z - 3)).polyline(plan).close().extrude(3.1).val())
    body = body.fuse(rail).clean()
    return body.cut(cam()).clean() if track else body


def groove(outward=None):
    """Material removed from the stamp. It runs past the edge and above the rear face, through air only."""
    g = P.groove
    out = -getattr(g, "from") if outward is None else outward
    start = P.stampEdgeX - out
    return along_x(start, P.stampEdgeX + getattr(g, "from") + g.length - start, rail_profile(g.mouth, g.head, g.depth, 0.5))


# ---- what they fit: straight-edged stamp and cutter in the assembly frame -------------------------------------
def stamp(blank=False):
    b = box(P.stampEdgeX, 22, -20, 20, P.stampRearZ - P.backing.nominal, P.stampRearZ)
    return b if blank else b.cut(groove()).clean()


def ear():
    """Ear and parking pad, 3.00 thick: the hull of both circles and a strip on the cutter wall, as in R23.3,
    ending wallLand short of the wall (the lip and the wall behind it are solid there)."""
    e = P.ear
    (ax, ra), (by, rb) = (PIVOT, e.diameter/2), (P.dimpleRadius, e.pad/2)
    x1 = e.blendX + e.blendWidth
    t = math.acos((ra - rb)/by)  # outer tangent of the two circles
    nx, ny = -math.sin(t), math.cos(t)
    dx, dy = e.blendX - PIVOT, e.blendTo - by
    a = math.atan2(dy, dx) + math.acos(rb/math.hypot(dx, dy))  # tangent from the strip's far corner to the pad
    pts = [(ax, -ra), (x1, e.blendFrom), (x1, e.blendTo), (e.blendX, e.blendTo), (ax + rb*math.cos(a), by + rb*math.sin(a)),
           (ax + rb*nx, by + rb*ny), (ax + ra*nx, ra*ny)]
    web = cq.Workplane("XY", origin=(0, 0, -e.thickness)).polyline(pts).close().extrude(e.thickness).val()
    plan = web.fuse(cyl(e.diameter, -e.thickness, 0, ax), cyl(e.pad, -e.thickness, 0, ax, by)).clean()
    wall = P.stampEdgeX - P.cutter.clearance - P.cutter.wall
    return plan.intersect(box(-20, wall - e.wallLand, -20, 20, -10, 1)).clean()


def rim(plain=False):
    c, e = P.cutter, P.ear
    bore = P.stampEdgeX - c.clearance
    wall, lip = bore - c.wall, bore - c.wall - c.lipExtension
    prof = [(bore, 0), (bore, -c.height), (bore - c.edge, -c.height), (wall, -c.lipHeight), (lip, -c.lipFlange), (lip, 0)]
    body = cq.Workplane("XZ", origin=(0, 20, 0)).polyline(prof).close().extrude(40).val()
    if plain:
        return body
    # The ear is flat and 3.00 thick all over: the lip's slope is filled or taken off inside its outline.
    body = body.cut(ear().translate(V(0, 0, -e.thickness))).fuse(ear())
    return body.cut(cyl(e.pivotHole, -5, 1, PIVOT), cyl(e.parkingHole, -5, 1, *polar(P.dimpleRadius, 90))).clean()


# ---- app-frame and printing poses -------------------------------------------------------------------------------
O, X, Y = V(0, 0, 0), V(1, 0, 0), V(0, 1, 0)


def on_bed(s):
    b = s.BoundingBox()
    return s.translate(V(-(b.xmin + b.xmax)/2, -(b.ymin + b.ymax)/2, -b.zmin))


def printed():
    return dict(lever=on_bed(lever().rotate(O, X, 180)), receiver=on_bed(receiver().rotate(O, Y, -90)),
                pinHalf=on_bed(half().rotate(O, X, 90)), clip=on_bed(clip_flat()))


def tool():
    """Groove in the stamp's app frame: origin on the edge at the rear face, +X into the stamp, +Z into the backing."""
    return groove(P.groove.overcut).translate(V(-P.stampEdgeX, 0, -P.stampRearZ)).rotate(O, X, 180)


def turned(s, deg):
    return s.rotate(V(PIVOT, 0, 0), V(PIVOT, 0, 1), deg)

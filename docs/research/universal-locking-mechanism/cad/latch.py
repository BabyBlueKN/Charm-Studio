"""The swing latch on the stamp's back: one solid lever and one glued bridge per lock. Research CAD only; the program does not use it.

Frame as in parts.py: the origin is on the stamp's edge, +X points out of the cookie, +Y along the edge, z = 0 is the cutter's
pressing face and +z points to the blade. The stamp's back lies at z = `home`; the lock stands on it, towards z = 0.
`turn`: 0 shut (nose out through the wall), 80 open (nose along the edge). Hand -1 is the mirror image (parts.put).
"""
import math

import cadquery as cq
import numpy as np

from parts import GAP, K, P, V, box, slab

T = P["latch"]
H, D, SWING = T["home"], T["pivot"], T["swing"]
TIP = D + T["reach"]                       # pivot to the nose's tip
TOP = H - T["thick"]                       # the lever's upper side
CEIL = TOP - T["lift"]                     # underside of the roof
ROOF = CEIL - T["roof"]                    # the bridge's top
CONTACT = math.pi - math.acos(min(1, math.sqrt(T["hub"]**2 - T["bumpAt"]**2)/T["hub"]))   # where the bump meets the hub


def cyl(r, z0, z1, x=-D, y=0.0):
    return cq.Solid.makeCylinder(r, z1 - z0, V(x, y, z0))


def at(pts, z0, z1):
    """Prism of a plan given round the pivot."""
    return slab([(x - D, y) for x, y in pts], z0, z1)


def nose_plan(grow=0.0):
    a, b, r = T["noseRoot"] + grow, T["noseTip"] + grow, TIP + grow
    q = math.asin(b/r)
    return [(0, -a), (T["hub"], -a), *[(r*math.cos(t), r*math.sin(t)) for t in np.linspace(-q, q, 13)], (T["hub"], a), (0, a)]


def turned(s, turn):
    return s.rotate(V(-D, 0, 0), V(-D, 0, 1), turn) if turn else s


def lever(turn=0.0):
    """Nose, hub, arm and thumb tab in one piece. Printed as it lies on the stamp, tab up."""
    b, e = T["bevel"], 1e-3
    nose = at(nose_plan(), TOP, H)
    # the tip is bevelled on both sides, so that it finds the slot when the stamp sits a little high or low
    bevel = cq.Workplane("XZ", origin=(-D, 9, 0)).polyline([(0, TOP), (TIP - b, TOP), (TIP + e, TOP + b), (TIP + e, H - b), (TIP - b, H), (0, H)]).close().extrude(18).val()
    nose = nose.intersect(bevel)
    arm = at([(0, -T["arm"]), (-T["tabTo"], -T["arm"]), (-T["tabTo"], T["arm"]), (0, T["arm"])], TOP, H)
    tab = at([(-T["tabFrom"], -T["arm"]), (-T["tabTo"], -T["arm"]), (-T["tabTo"], T["arm"]), (-T["tabFrom"], T["arm"])], 0, H)
    s = cyl(T["hub"], TOP, H).fuse(nose, arm, tab).intersect(cyl(T["tabTo"], -1, H + 1))
    s = s.cut(cyl(T["hole"]/2, -1, H + 1), cq.Solid.makeCone(T["hole"]/2, T["hole"]/2 + .3, .3, V(-D, 0, H - .3)))
    for sign in (1, -1):                   # notches for both hands, so that every lever is alike
        for a in (CONTACT, CONTACT - math.radians(SWING)):
            s = s.cut(notch(sign*a))
    return turned(s.clean(), turn)


def notch(a, w=.2):
    r, c = T["hub"], T["click"]
    f = lambda u, v: (u*math.cos(a) - v*math.sin(a), u*math.sin(a) + v*math.cos(a))
    return at([f(r - c, -w), f(r + .3, -w - c - .3), f(r + .3, w + c + .3), f(r - c, w)], TOP - 1, H + 1)


def sector(r, a0, a1, z0, z1, r0=0.0):
    arc = [math.radians(t) for t in np.linspace(a0, a1, 40)]
    pts = [(r*math.cos(t), r*math.sin(t)) for t in arc] + ([(r0*math.cos(t), r0*math.sin(t)) for t in reversed(arc)] if r0 else [(0, 0)])
    return at(pts, z0, z1)


def cover_plan():
    """The bridge from above. On the edge side an arc of 18 mm, so that it stays inside round stamps from 40 mm."""
    c = 18.0
    edge = [(D - .3 - c + math.sqrt(c*c - y*y), y) for y in np.linspace(-7.5, 10.2, 40)]
    return [(-7.4, 10.2), (-7.4, 2.25), (-4.6, 0), (-3, -5), (0.2, -7.5), *edge]


def bridge():
    """Roof, pivot post, two feet that are also the stops, and the click spring. Printed on its feet; the roof bridges about 4 mm."""
    z = H + T["seat"]
    plan = at(cover_plan(), ROOF, z)
    # the tab stands up beside the roof: its own sweep, outside the hub, is cut out of it
    s0 = T["stopSlack"]
    long = at([(0, -T["arm"] - .1), (-30, -T["arm"] - .1), (-30, T["arm"] + .1), (0, T["arm"] + .1)], ROOF - 1, z + 1)
    tab = sector(30, 180 - s0, 180 + SWING + s0, ROOF - 1, z + 1).fuse(turned(long, -s0), turned(long, SWING + s0)).cut(cyl(4.75, ROOF - 2, z + 2))
    roof = plan.intersect(box(-60, 60, -60, 60, ROOF, CEIL)).cut(tab)
    # what may stand on the stamp: everything the lever never sweeps
    feet = plan.intersect(box(-60, 60, -60, 60, CEIL - .01, z)).cut(tab)
    lo, hi = ROOF - 1, z + 1
    # the lever's sweep: both end places, and the sectors between them (exact, as nose and arm end on circles round the pivot)
    arm = at([(0, -T["arm"]), (-9, -T["arm"]), (-9, T["arm"]), (0, T["arm"])], lo, hi).intersect(cyl(T["tabTo"] + .3, lo, hi))
    free = [cyl(T["hub"] + .25, lo, hi), sector(TIP + .3, -s0, SWING + s0, lo, hi), sector(T["tabTo"] + .3, 180 - s0, 180 + SWING + s0, lo, hi)]
    for q in (-s0, SWING + s0):
        free += [turned(at(nose_plan(), lo, hi), q), turned(arm, q)]
    x0, x1 = -T["leafAt"] - T["leaf"], -T["leafAt"]
    free.append(at([(x0 - .6, 0), (-2.9, 0), (-2.9, T["leafRoot"]), (x0 - .6, T["leafRoot"])], ROOF - 1, z + 1))
    feet = feet.cut(*free)
    leaf = at([(x0, T["leafFree"]), (x1, T["leafFree"]), (x1, T["leafRoot"] + .5), (x0, T["leafRoot"] + .5)], CEIL + T["leafGap"], z)
    a, c, w = CONTACT, T["click"], .15
    f = lambda u, v: (u*math.cos(a) - v*math.sin(a), u*math.sin(a) + v*math.cos(a))
    r = T["hub"] - c + .05
    bump = at([f(r, -w), f(r, w), f(r + 1.6, w + 1.0), f(r + 1.6, -w - 1.0)], CEIL + T["leafGap"], z).intersect(at([(x0 + .2, T["leafFree"]), (0, T["leafFree"]), (0, 6), (x0 + .2, 6)], ROOF, z))
    s = roof.fuse(feet, cyl(T["post"]/2, CEIL - .01, z), leaf, bump).clean()
    # only the parts joined to the roof
    return max(s.Solids(), key=lambda q: q.Volume())


def seats():
    """Shallow places in the stamp's back: they put the bridge in the right spot. Deeper under the click spring, which has to move."""
    z, g = H + T["seat"], T["seatGap"]
    b = bridge()
    out = [cyl(T["post"]/2 + g, H - .01, z)]
    x0 = -T["leafAt"] - T["leaf"]
    out.append(at([(x0 - .6, T["leafFree"] - .5), (-2.0, T["leafFree"] - .5), (-2.0, T["leafRoot"] + .1), (x0 - .6, T["leafRoot"] + .1)], H - .01, z + .3))
    foot = b.intersect(box(-60, 60, -60, 60, z - .3, z)).cut(cyl(T["post"]/2 + .1, 0, 20))
    for q in foot.Solids():
        face = min(q.Faces(), key=lambda f: f.Center().z)
        wire = max(face.outerWire().offset2D(g), key=lambda w: w.Length())
        out.append(cq.Solid.extrudeLinear(wire, [], V(0, 0, 1)).translate(V(0, 0, H - .01 - face.Center().z)).intersect(box(-60, 60, -60, 60, H - .01, z)))
    return out


def window(back=0.0):
    """All the cutter needs: a slot through its wall, cut by the nose's own sweep, so that it suits every curve."""
    g, h = T["windowGap"], T["windowHeightGap"]
    z0, z1 = TOP - h, H + h
    s = sector(TIP + .5, -T["stopSlack"], SWING, z0, z1).fuse(turned(at(nose_plan(g), z0, z1), -T["stopSlack"]))
    return s.translate(V(-back, 0, 0))

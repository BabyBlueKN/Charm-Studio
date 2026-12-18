"""LK-01. Millimetres, plate 17 axes. t = 0 open, 1 shut."""
import json
import math

import cadquery as cq

from cartslide import K, LO, N, TIP, TOP
from parts import GAP, HERE, HOME, V, WALL, along_y, box, put, slab
from thumb import notch

P = json.loads((HERE / "data/reverse-params.json").read_text())
X, A, T = P["pivotX"], P["arm"], P["stroke"]
G, J, R, H = P["guideGap"], P["jointGap"], P["pinRadius"], P["pivotRadius"]
Z, U, B = P["rockerBottom"], P["rockerTop"], P["buttonBottom"]
L, W = P["rockerHalfLength"], P["rockerHalfWidth"]
D = P["buttonLength"]/2
LEFT, RIGHT = X-D-T/2, X+D+T/2
Y0, Y1 = 3., 13.
LOW, HIGH = -5., 16.8
EDGE, HEIGHT = 17., 9.1
RAD = 22.5
SITES = [dict(p=(RAD*math.cos(a), RAD*math.sin(a)), angle=math.degrees(a))
         for a in (0, 2*math.pi/3, 4*math.pi/3)]


def pin(x, y, r, lo, hi):
    return cq.Solid.makeCylinder(r, hi-lo, V(x, y, lo))


def bolt(t):
    # Plate 17's chamfered nose and upper ramp. Flat sole for printing pin up.
    x = X-T/2
    end, step, high = x+2, GAP+.05, K["high"]
    plan = slab([(TIP, .5-N), (TIP+.5, -N), (end, -N), (end, N),
                 (TIP+.5, N), (TIP, N-.5)], LO, TOP)
    profile = [(TIP, LO+.5), (TIP+.5, LO), (end, LO), (end, TOP),
               (step+TOP-high, TOP), (step, high), (TIP+.5, high), (TIP, high-.5)]
    return (plan.intersect(along_y(profile, -3, 3)).fuse(pin(x, 0, R, TOP, U-.15))
            .clean().translate(V(T*(1-t), 0, 0)))


def rocker(t):
    # Radial slots take up the change in distance to each pin as the bar turns.
    s = box(X-W, X+W, A-L, A+L, Z, U).cut(pin(X, A, H+J, Z-1, U+1))
    for sign in (-1, 1):
        a, b = sorted(A+sign*d for d in (A-.15, math.hypot(A, T/2)+.15))
        r = R+J
        slot = box(X-r, X+r, a, b, Z-1, U+1).fuse(
            *[pin(X, y, r, Z-1, U+1) for y in (a, b)])
        s = s.cut(slot)
    angle = math.degrees(math.atan2(T*(.5-t), A))
    return s.clean().rotate((X, A, 0), (X, A, 1), angle)


def yz(points, a, b):
    return cq.Workplane("YZ", origin=(a, 0, 0)).polyline(points).close().extrude(b-a).val()


def button(t):
    # Sloping shoulders print from the thumb face. Two shallow traction grooves.
    a, b, lip = X-D, X+D, P["lip"]
    s = yz([(Y0, B), (Y1, B), (Y1, 6.6), (Y1-lip, 6.6+lip),
            (Y1-lip, 10.6), (Y0+lip, 10.6), (Y0+lip, 6.6+lip), (Y0, 6.6)], a, b)
    for x in (X-T/2, X+T/2):
        s = s.cut(slab([(x-.85, Y1+.01), (x, Y1-.42), (x+.85, Y1+.01)], B-1, 8))
    for x in (X-1, X+1):
        s = s.cut(along_y([(x-.5, 10.7), (x+.5, 10.7), (x, 10.2)], 2, 14))
    return s.fuse(pin(X, 2*A, R, Z+.15, B)).clean().translate(V(T*(t-.5), 0, 0))


def strip(x0, x1, y, thickness, offset, z0, z1):
    """Plan of a flexed beam, sampled along its length."""
    xs = [x0+(x1-x0)*i/16 for i in range(17)]
    return slab([(x, y+offset(x)) for x in xs] +
                [(x, y+thickness+offset(x)) for x in reversed(xs)], z0, z1)


def cover(click=0., squeeze=0.):
    # Cover printed top down. Both snap leaves run along X, free at their outer ends.
    lip = P["lip"]
    s = box(2.5, LEFT, LOW, HIGH, B, HEIGHT).fuse(
        box(RIGHT, 15.6, -3.15, 15, B, HEIGHT),
        box(LEFT, RIGHT, -3.15, Y0-G, B, HEIGHT),
        box(LEFT, RIGHT, 14.45, 15, B, HEIGHT))
    for y, sign in ((Y0-G, 1), (Y1+G, -1)):
        back = y-sign*(1.6 if sign < 0 else .5)
        s = s.fuse(yz([(back, 6.8), (y, 6.8), (y+sign*lip, 6.8+lip),
                       (y+sign*lip, HEIGHT), (back, HEIGHT)], LEFT, RIGHT))
    y = Y1+G
    def bend(x):
        u = 2*min(x-LEFT, RIGHT-x)/(RIGHT-LEFT)
        return click*u*u*(3-2*u)
    beam = strip(LEFT, RIGHT, y, P["beam"], bend, B, 6.5)
    s = s.fuse(beam, slab([(X-.6, y+click+.03), (X, y+click-P["bump"]),
                           (X+.6, y+click+.03)], B, 6.5))
    for y, sign in ((LOW, 1), (HIGH, -1)):
        def flex(x):
            u = (x-LEFT)/(13.5-LEFT)
            return sign*squeeze*u*u*(3-u)/2
        leaf = strip(LEFT, 14.45, y, sign*P["snapThickness"], flex, B, HEIGHT)
        base = y+flex(13.5)
        tip = base-sign*P["barb"]
        hook = yz([(base+sign*.2, B), (base, B), (tip, B+.6),
                   (tip, B+.9), (base+sign*.2, B+.9)], 13.5, 14.4)
        s = s.fuse(leaf, hook)
    return s.clean()


def housing():
    # Broad base joins the curved rim. Cut the bore after joining all three bases.
    return box(-6, EDGE, LOW-1.5, HIGH+1.5, 0, 2.5).fuse(
        box(1.2, EDGE, LOW-1.5, HIGH+1.5, 2.5, HEIGHT))


def cuts():
    n = N+G
    return [box(-9, X+T/2+2+G, -n, n, LO-G, TOP+G),
            box(-9, WALL+.1, -R-G, R+G, TOP, U+.05),
            box(WALL, 15.75, -3.1, 11.2, Z-G, 12),
            box(WALL, 15.75, 11, 13.1, B-G, 12),
            box(WALL, 15.75, LOW-G, HIGH+G, B, 12),
            box(13.3, 14.6, LOW-.8, LOW, B, B+1.05),
            box(13.3, 14.6, HIGH, HIGH+.8, B, B+1.05)]


def ring():
    s = pin(0, 0, RAD+WALL, 0, 8).fuse(pin(0, 0, RAD+WALL+5, 0, 2.5))
    for q in SITES:
        s = s.fuse(put(housing(), q))
    s = s.cut(pin(0, 0, RAD+GAP, -1, 12))
    for q in SITES:
        for tool in cuts():
            s = s.cut(put(tool, q))
        s = s.fuse(put(pin(X, A, H, Z-G, U), q))
    return s.clean()


def disc():
    s = pin(0, 0, RAD, 0, 4)
    for q in SITES:
        s = s.cut(put(notch(), q))
    return s.translate(V(0, 0, HOME))


"""The sideways slide, made stronger. Same movement as sideslide.py and again two parts. What is different:

1. The pocket is closed at both ends, so the button meets a solid wall each way. No catch.
2. The button is pressed in once, for good. Both ledges run through without a gap, and so does the button's foot on the blade's side. It goes in upright,
   because the pin has to go straight into the bolt: first a little outwards, so that the stiff foot passes the blade's ledge, while the leaf with the long
   foot springs aside; then inwards under the ledge, and the long foot springs out under the other one. The rim's outer edge of the pocket is chamfered, and
   the button's two ends rest on it with a shoulder: that keeps the button inwards. Lifting it pushes it outwards, so the long foot bites deeper.
3. The pin is a diamond instead of a 1.6 round, with a flared foot, and the slot in the bolt is closed.
4. The spring bends less at each click.

Frame as in parts.py. `s`: the pin's place along the rim, from Y_OPEN to Y_SHUT.
"""
import math

import cadquery as cq
import numpy as np
from scipy.spatial import ConvexHull

from parts import GAP, P, V, WALL, box, slab
from sideslide import prism

K = P["strong"]
TIP = GAP - K["reach"]
Y_OPEN = K["y0"]
Y1 = Y_OPEN + K["dwellOpen"]
Y2 = Y1 + K["travel"]/K["slope"]
Y_SHUT = Y2 + K["dwellShut"]
STROKE, MID = Y_SHUT - Y_OPEN, (Y_OPEN + Y_SHUT)/2
ZB, ZT, LO, H, FLARE = K["z0"], K["railTop"], K["low"], K["half"], K["flare"]
IN, OUT = K["neckFrom"], K["neckTo"]          # the button between the ledges
FACE = OUT - K["back"]          # its outer side, set back by what it moves outwards on the way in
FI, FO = IN - K["lip"], FACE + K["barb"]          # its feet
ASIDE = K["lip"] - K["gap"] + .01          # how far outwards the button goes on its way in
PIN_X = FI + K["pin"]          # the pin stands on the inner foot
TAIL = PIN_X + K["pin"] + K["slotGap"] + K["web"]
YB = Y_SHUT + K["pinTrim"] + K["slotGap"] + K["web"]
EDGE = TAIL + K["travel"] + .12 + .6
A0, B0 = Y_OPEN - H - K["endGap"], Y_SHUT + H + K["endGap"]          # the pocket's ends
START, END = A0 - K["wall"], B0 + K["wall"]
ROOT, TIP_Y = -H + K["block"], H - K["block"] - .35          # the leaf, seen from the pin
BUMP_Y = TIP_Y - .95
LEAVES = dict(soft=.65, normal=.75, firm=.85)
HOLD = ZB + .75          # the long foot is flat from here, rising .2 towards the leaf


def drawn_back(s):
    return K["travel"] - min(max((s - Y1)*K["slope"], 0), K["travel"])


def diamond(g=0.0):
    """The pin's outline: where a strip along the rim and a strip along the slant cross, its long corners cut off."""
    a, q = K["pin"] + g, K["slope"]
    n = math.hypot(1, q)
    pts = [(a, (a + a*n)/q), (a, (a - a*n)/q), (-a, -(a + a*n)/q), (-a, -(a - a*n)/q)]
    t = K["pinTrim"] + g
    out = []
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):          # clip at |y| = t
        ts = sorted({0., 1., *[(c - y0)/(y1 - y0) for c in (-t, t) if abs(y1 - y0) > 1e-9 and 0 < (c - y0)/(y1 - y0) < 1]})
        out += [(x0 + (x1 - x0)*u, y0 + (y1 - y0)*u) for u in ts if abs(y0 + (y1 - y0)*u) <= t + 1e-9]
    p = np.array(out)
    return p[ConvexHull(p).vertices]


def flared(pts, z, h):
    """Outline `pts` at z, growing outwards at 45 degrees up to z + h."""
    return cq.Workplane("XY", origin=(0, 0, z)).polyline(pts).close().extrude(h, taper=-45).val()


def slot():
    d, x = diamond(K["slotGap"]), PIN_X
    line = [(x - K["travel"], Y_OPEN - .15), (x - K["travel"], Y1), (x, Y2), (x, Y_SHUT)]
    res = []
    for a, b in zip(line, line[1:]):
        p = np.concatenate([d + a, d + b])
        p = [tuple(q) for q in p[ConvexHull(p).vertices]]
        res += [slab(p, 0, 9), flared(p, ZB - FLARE - .06, 1)]
    return res


def bolt(s=Y_SHUT):
    n, b, z0, z1, x0 = K["nose"]/2, .5, LO, K["high"], GAP + .05
    s0 = slab([(TIP + b, -n), (TIP, -n + b), (TIP, n - b), (TIP + b, n), (x0, n), (x0 + .8, YB), (TAIL, YB), (TAIL, -n)], z0, z1)
    s0 = s0.intersect(prism([(TIP, z0 + b), (TIP + b, z0), (TAIL, z0), (TAIL, z1 - .75), (TAIL - 1.5, z1), (TIP + b, z1), (TIP, z1 - b)], -20, 20))
    return s0.cut(*slot()).clean().translate(V(drawn_back(s), 0, 0))


def way(d):
    """Where the button is on its way in, d above its place: out and up at 45 degrees, then straight up."""
    return V(min(d, ASIDE), 0, d)


def bent(y):
    """How far the leaf is out of the way at y, as a part of what it is at its tip."""
    u = np.clip((y - ROOT)/(TIP_Y - ROOT), 0, 1)
    return (3*u*u - u**3)/2


def inner_foot(g=0.0):
    f, t = ZB + K["flank"] + .4*g, K["lip"]
    return [(OUT - 1, ZB - g), (FI - g, ZB - g), (FI - g, f), (IN - g, f + t), (OUT - 1, f + t)]


def long_foot():
    """On the leaf, deeper towards the tip, as the leaf bends. Slanted below, so that it springs aside on the way in; nearly flat above."""
    b, ys = K["barb"], np.linspace(ROOT + 1, TIP_Y, 12)
    side = prism([(FACE - .3, ZB), (FACE + .05, ZB), (FO, HOLD - .1), (FO, HOLD), (FACE, HOLD + .2), (FACE - .3, HOLD + .2)], -H, H)
    return side.intersect(slab([(FACE - .3, ys[0]), *[(FACE + b*bent(y), y) for y in ys], (FACE - .3, TIP_Y)], 0, 20))


def button(s=Y_SHUT, leaf=K["leaf"], bump=True, barb=True):
    """Printed upside down, the pin up. Without `barb`: as if the leaf were bent out of the way."""
    e, zb, g, n, w = .4, K["bottom"], K["slit"], K["block"], K["shoulder"]
    c = OUT + K["gap"] - (ZT - w) - .1          # the shoulder's slant: x - z
    top = OUT + w
    b = prism([(IN, ZB), (FACE, ZB), (FACE, FACE - c), (top, top - c), (top, zb - e), (top - e, zb), (IN + e, zb), (IN, zb - e)], -H, H)
    b = b.intersect(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(-H, 0), (-H, zb - e), (-H + e, zb), (H - e, zb), (H, zb - e), (H, 0)]).close().extrude(30).val())
    b = b.fuse(prism(inner_foot(), -H, H)).cut(prism([(FI - 1, ZB - .75), (FI + .25, ZB), (FI, ZB + .25), (FI - 1, ZB + 1.25)], -H, H).intersect(box(-9, 20, -H, H, ZB, 20)))
    x0 = FACE - leaf
    b = b.cut(box(x0 - g, x0, ROOT + g/2, H - n, 0, 20), cq.Solid.makeCylinder(g/2, 20, V(x0 - g/2, ROOT + g/2, 0)), box(x0 - .1, 20, TIP_Y, H - n, 0, 20),
              box(FACE, 20, ROOT, H - n, 0, 20))
    for q in np.arange(-H + 1.4, H - 1, 1.9):
        b = b.cut(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(q - .45, zb + .01), (q, zb - .45), (q + .45, zb + .01)]).close().extrude(9 + x0 - g).val())
    if barb:
        b = b.fuse(long_foot())
    if bump:
        t, q = OUT + K["bump"], OUT + K["bump"] - FACE
        side = prism([(FACE - .3, 4.8), (t, 4.8), (t, 5.25), (FACE, 5.25 + q), (FACE - .3, 5.25 + q)], BUMP_Y - 1, BUMP_Y + 1)
        b = b.fuse(side.intersect(slab([(FACE - .3, BUMP_Y - .25 - q), (FACE, BUMP_Y - .25 - q), (t, BUMP_Y - .25), (t, BUMP_Y + .25), (FACE, BUMP_Y + .25 + q), (FACE - .3, BUMP_Y + .25 + q)], 0, 20)).intersect(box(0, 20, -H, TIP_Y, 0, 20)))
    pin = [(PIN_X + x, y) for x, y in diamond()]
    b = b.fuse(slab(pin, LO + .05, ZB + .3), flared(pin, ZB - FLARE, FLARE + .02).intersect(box(FI, 20, -20, 20, 0, 20)))
    return b.clean().translate(V(0, s, 0))


def house_plan(r=1.6):
    e = EDGE
    arc = lambda x, y, q, t0, t1: [(x + q*math.cos(t), y + q*math.sin(t)) for t in np.linspace(t0, t1, 9)]
    return [(WALL - .6, START), *arc(e - r, START + r, r, -math.pi/2, 0), *arc(e - r, END - r, r, 0, math.pi/2), (WALL - .6, END)]


def body():
    return slab(house_plan(), 0, ZT)


def cuts():
    g, n, r = K["gap"], K["nose"]/2, K["roof"]
    tail = TAIL + K["travel"]
    pocket = prism([(WALL - .6, r), (tail + .12, r), (tail + .12, K["high"] - .75 + .12), (FO + g, ZB - g + .02), (FO + g, ZB + .1), (WALL - .6, ZB + .1)], -n - .15, YB + .15)
    window = box(-3, WALL + .1, -n - .15, YB + .15, r, K["high"] + .34)
    e, w = OUT + g, K["shoulder"]
    well = prism([*inner_foot(g), (e, HOLD + .2 + g), (FO + g, HOLD + g), (FO + g, ZB - g)], A0, B0).fuse(box(IN - g, e, A0, B0, ZB, 30))
    # the bump's lane lies above the ledge's lower part, which stays whole. The hill makes the click; its top slopes, so that the button can be pressed in
    o, y = OUT + K["bump"] + .12, BUMP_Y
    lane = box(OUT, o, Y_OPEN + y - .85, Y_SHUT + y + .85, 4.7, 30)
    h, u0, u1 = K["ridge"] + .12, Y_OPEN + y + .25 + K["ridge"] + .06, Y_SHUT + y - .25 - K["ridge"] - .06
    hill = slab([(o - h, u0), (o - h, u1), (o + .5, u1 + h + .5), (o + .5, u0 - h - .5)], 4, 20).intersect(prism([(o - h, 4), (o + 1, 4), (o + 1, ZT + 1), (o - h + .5, ZT), (o - h, ZT - .5)], -30, 30))
    chamfer = prism([(e - .1, ZT - w - .1), (e + w + 1, ZT + 1), (e - .1, ZT + 1)], A0, B0)
    return [pocket, window, well, lane.cut(hill), chamfer]


def click(leaf=K["leaf"], mu=.35):
    """The leaf as a beam, E 2000."""
    ln, h, d = BUMP_Y - ROOT, K["bottom"] - ZB, K["ridge"]
    f = 3*2000*(h*leaf**3/12)/ln**3*d
    return dict(leaf=leaf, push_N=round(f*((1 + mu)/(1 - mu) + mu), 1), strain_pct=round(150*leaf*d/ln**2, 2))


def pin_holds(pts, slope, arm, upright=21.0):
    """Push on the button, N, at which the pin starts to give with the bolt blocked: bending across the layers. `pts`: the pin's outline, `arm`: from the
    middle of the touching faces to where the pin has this outline."""
    n = np.array([1, -slope])/math.hypot(1, slope)
    p = np.asarray(pts)@np.c_[n, (n[1], -n[0])]          # across and along the slant
    x, y = p[:, 0], p[:, 1]
    c = x*np.roll(y, -1) - np.roll(x, -1)*y
    i = abs((c*(x*x + x*np.roll(x, -1) + np.roll(x, -1)**2)).sum())/12
    return round(upright*(i/abs(x).max())/arm/math.hypot(1, 1/slope), 1)


def wall_holds(flat=35.0, upright=21.0):
    """Push on the button, N, at which the pocket's end wall starts to give: held at both sides like a beam, and at its foot like a shelf."""
    wide, high, t = OUT - IN + .2, ZT - ZB, K["wall"]
    return round(flat*(high*t*t/6)*12/wide + upright*(wide*t*t/6)/(high/2))


def snap(leaf=K["leaf"], mu=.35, flat=35.0):
    """Pressing the button in, once: the leaf's tip gives way to the ledge. And the pull, N, at which the long foot's side starts to give: the ledge as a
    shelf, and the leaf bent upwards at its root."""
    under = FO - OUT - K["gap"]          # at rest
    d, ln, h, wide = under + ASIDE, TIP_Y - ROOT, K["bottom"] - ZB, 3.0
    f, t = 3*2000*(h*leaf**3/12)/ln**3*d, (HOLD - .1 - ZB)/(K["barb"] - .05)
    return dict(leaf=leaf, tip_gives_way_mm=round(d, 2), strain_once_pct=round(150*leaf*d/ln**2, 2), press_in_N=round(f*(1 + mu*t)/(t - mu), 1), foot_under_the_ledge_mm=round(under, 2),
                and_when_lifted_mm=round(d, 2), ledge_gives_N=round(flat*wide*(4.7 - HOLD - .2 - K["gap"])**2/6/(d/2 + .05)), leaf_gives_N=round(flat*leaf*h*h/6/(ln - wide/2)))

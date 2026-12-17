"""The sideways slide, made stronger. Same movement as sideslide.py and again two parts. What is different:

1. The pocket is closed at both ends, so the button meets a solid wall each way. No catch.
2. The button drops straight in, with the pin in the middle of its way: its feet pass through gaps in the pocket's two ledges. Moved to either side, the feet
   are under solid ledges. Nothing springy holds it.
3. The pin is a diamond instead of a 1.6 round, with a flared foot, and the slot in the bolt is closed.
4. The spring only clicks, and bends less.

Frame as in parts.py. `s`: the pin's place along the rim, from Y_OPEN to Y_SHUT; MID is where the button goes in.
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
FI, FO = IN - K["lip"], OUT + K["lip"]          # its feet
PIN_X = FI + K["pin"]          # the pin stands on the inner foot
TAIL = PIN_X + K["pin"] + K["slotGap"] + K["web"]
YB = Y_SHUT + K["pinTrim"] + K["slotGap"] + K["web"]
EDGE = TAIL + K["travel"] + .12 + .6
A0, B0 = Y_OPEN - H - K["endGap"], Y_SHUT + H + K["endGap"]          # the pocket's ends
START, END = A0 - K["wall"], B0 + K["wall"]
ROOT, TIP_Y = -H + K["foot"], H - K["foot"] - .35          # the leaf, seen from the pin
BUMP_Y = TIP_Y - .7
LEAVES = dict(soft=.55, normal=.65, firm=.75)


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


def feet(y0, y1, g=0.0, inner=True, outer=True):
    """Foot under the ledges, 45 degrees on top. `g`: room round it."""
    m, f, t, a, b = (IN + OUT)/2, ZB + K["flank"] + .4*g, K["lip"], ZB - g, 12
    i, o, u, w = (FI - g, FO + g, IN - g, OUT + g)
    left = [(m, a), (i, a), (i, f), (u, f + t), (m, f + t)] if inner else [(m, a), (m, f + t)]
    right = [(w, f + t), (o, f), (o, a)] if outer else [(w, f + t), (w, a)]
    return prism([*left, *right], y0, y1)


def button(s=Y_SHUT, leaf=K["leaf"], bump=True):
    """Printed upside down, the pin up."""
    e, zb, g, n = .4, K["bottom"], K["slit"], K["foot"]
    b = prism([(IN, ZB), (OUT, ZB), (OUT, zb - e), (OUT - e, zb), (IN + e, zb), (IN, zb - e)], -H, H)
    b = b.intersect(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(-H, 0), (-H, zb - e), (-H + e, zb), (H - e, zb), (H, zb - e), (H, 0)]).close().extrude(30).val())
    b = b.fuse(feet(-H, -H + n), feet(H - n, H), feet(-K["midFoot"], K["midFoot"], outer=False))
    x0 = OUT - leaf
    b = b.cut(box(x0 - g, x0, ROOT + g/2, H - n, 0, 20), cq.Solid.makeCylinder(g/2, 20, V(x0 - g/2, ROOT + g/2, 0)), box(x0 - .1, 20, TIP_Y, H - n, 0, 20))
    for q in np.arange(-H + 1.4, H - 1, 1.9):
        b = b.cut(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(q - .45, zb + .01), (q, zb - .45), (q + .45, zb + .01)]).close().extrude(9 + x0 - g).val())
    if bump:
        q = K["bump"]
        side = prism([(OUT - .3, 4.35), (OUT + q, 4.35), (OUT + q, 5.25), (OUT, 5.25 + q), (OUT - .3, 5.25 + q)], BUMP_Y - .7, BUMP_Y + .7)
        b = b.fuse(side.intersect(slab([(OUT - .3, BUMP_Y - .7), (OUT, BUMP_Y - .7), (OUT + q, BUMP_Y - .25), (OUT + q, BUMP_Y + .25), (OUT, BUMP_Y + .7), (OUT - .3, BUMP_Y + .7)], 0, 20)))
    pin = [(PIN_X + x, y) for x, y in diamond()]
    b = b.fuse(slab(pin, LO + .05, ZB + .05), flared(pin, ZB - FLARE, FLARE + .02).intersect(box(FI, 20, -20, 20, 0, 20)))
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
    well = feet(A0, B0, g).fuse(box(IN - g, OUT + g, A0, B0, ZB, 30))
    c, f, m = .05, K["foot"], K["midFoot"]
    gaps = [box(WALL, FO + g, MID + q0 - c, MID + q1 + c, ZB, 30) for q0, q1 in ((-H, -H + f), (H - f, H))] + [box(WALL, IN, MID - m - c, MID + m + c, ZB, 30)]
    # the bump's lane lies above the ledge's lower part, which stays whole. The hill makes the click; its top slopes, so that the button can be pressed in
    o, y = OUT + K["bump"] + .12, BUMP_Y
    lane = box(OUT, o, Y_OPEN + y - .85, Y_SHUT + y + .85, 4.25, 30)
    h, w, u = K["ridge"] + .12, STROKE/2 - .25 - K["ridge"] - .06, MID + y
    hill = slab([(o - h, u - w), (o - h, u + w), (o + .5, u + w + h + .5), (o + .5, u - w - h - .5)], 4, 20).intersect(prism([(o - h, 4), (o + 1, 4), (o + 1, ZT + 1), (o - h + .5, ZT), (o - h, ZT - .5)], -30, 30))
    return [pocket, window, well, *gaps, lane.cut(hill)]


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

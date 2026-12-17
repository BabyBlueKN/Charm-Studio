"""The sideways slide: a button under the rim slides along it; its pin runs in a slanted slot of the bolt and moves the bolt in or out. At both ends the slot
runs along the rim, so there the bolt cannot move the button. Nothing shows on the hand's side.

Local frame as in parts.py: x outwards from the stamp's edge, y along the rim, z = 0 the pressing face, the blade at +z.
`s`: the pin's place along the rim, from Y_OPEN to Y_SHUT.
"""
import math

import cadquery as cq
import numpy as np
from contourpy import contour_generator
from matplotlib.path import Path
from scipy.spatial import cKDTree

from parts import GAP, P, V, WALL, box, slab

K = P["sideslide"]
TIP = GAP - K["reach"]                                   # tip of the nose when shut
Y_OPEN = K["y0"]
Y1 = Y_OPEN + K["dwellOpen"]                             # the slanted part begins
Y2 = Y1 + K["travel"]/K["slope"]                         # and ends
Y_SHUT = Y2 + K["dwellShut"]
STROKE = Y_SHUT - Y_OPEN
ZB, ZT, LO = K["z0"], K["railTop"], K["low"]


def prism(pts, y0, y1):
    """Profile in (x, z), from y0 to y1."""
    return cq.Workplane("XZ", origin=(0, y1, 0)).polyline(pts).close().extrude(y1 - y0).val()


def drawn_back(s):
    """How far the bolt is drawn back from shut with the pin at s."""
    return K["travel"] - min(max((s - Y1)*K["slope"], 0), K["travel"])


def slot_line():
    """Middle of the slot in the bolt, drawn shut: (x, y)."""
    x = K["pinAt"]
    return [(x - K["travel"], Y_OPEN - .15), (x - K["travel"], Y1), (x, Y2), (x, Y_SHUT)]


TAIL = K["pinAt"] + K["pin"]/2 + K["slotGap"] + K["web"]          # outer end of the bolt when shut
YB = Y_SHUT + K["pin"]/2 + K["slotGap"] + K["web"]                # its far side


def bolt(s=Y_SHUT):
    n, b = K["nose"]/2, .5
    z0, z1 = LO, K["high"]
    x0 = GAP + .05          # behind this the bolt may be wider than the nose
    s0 = slab([(TIP + b, -n), (TIP, -n + b), (TIP, n - b), (TIP + b, n), (x0, n), (x0 + .8, YB), (TAIL, YB), (TAIL, -n)], z0, z1)
    # bevels: the nose finds the notch, the tail clears the slanted rail
    s0 = s0.intersect(prism([(TIP, z0 + b), (TIP + b, z0), (TAIL, z0), (TAIL, z1 - .75), (TAIL - 1.5, z1), (TIP + b, z1), (TIP, z1 - b)], -20, 20))
    r, pts = K["pin"]/2 + K["slotGap"], slot_line()
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        d = math.hypot(bx - ax, by - ay)
        ux, uy = (bx - ax)/d, (by - ay)/d
        s0 = s0.cut(slab([(ax - uy*r, ay + ux*r), (ax + uy*r, ay - ux*r), (bx + uy*r, by - ux*r), (bx - uy*r, by + ux*r)], 0, 9), cq.Solid.makeCylinder(r, 9, V(ax, ay, 0)), cq.Solid.makeCylinder(r, 9, V(bx, by, 0)))
    s0 = s0.cut(box(K["pinAt"] - r, K["pinAt"] + r, Y_SHUT, 20, 0, 9))          # open at the shut end: the pin comes in here
    return s0.clean().translate(V(drawn_back(s), 0, 0))


def rail(g=0.0):
    """Dovetail of the button, wide side towards the hand. `g`: room for the groove."""
    i, o, f, t = K["inner"] - g, K["outer"] + g, K["flank"], K["slant"]
    return [(i, ZB - g), (i, ZB + f + g*.4), (i + t, ZB + f + t + g*.4), (i + t, 20), (o - t, 20), (o - t, ZB + f + t + g*.4), (o, ZB + f + g*.4), (o, ZB - g)]


LEAF_X = K["outer"] - K["slant"]
BARB_Y = K["half"]          # the barb's square face is the end of the button, seen from the pin


def flank(q, top):
    """Profile of the rail's outer side moved out by q: the barb, and the lane it runs in."""
    o, f, t = K["outer"] + q, K["flank"], K["slant"]
    return [(LEAF_X - .3, ZB - .1), (o, ZB - .1), (o, ZB + f), (o - t, ZB + f + t), (o - t, top)]


def button(s=Y_SHUT, leaf=K["leaf"], squeezed=False):
    """Printed as it stands, the pin up. It comes in from +y. `squeezed`: the leaf's barb left out."""
    h, e, zb = K["half"], .4, K["bottom"]
    b = prism(rail(), -h, h).intersect(box(-9, 20, -h, h, 0, zb))
    b = b.intersect(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(-h, 0), (-h, zb - e), (-h + e, zb), (h - e, zb), (h, zb - e), (h, 0)]).close().extrude(30).val())
    root, x0 = h - K["leafLength"], LEAF_X - leaf          # the leaf: rooted at -y, free at +y
    b = b.cut(box(x0 - K["slit"], x0, root, 20, 0, 20), box(LEAF_X, 20, root, 20, 0, 20))
    if not squeezed:
        q = K["barb"]
        o = K["outer"] + q
        p = prism([*flank(q, ZT), (LEAF_X - .3, ZT + q + .3)], h - 2.6, h).intersect(box(-9, 20, -h, h, ZB, 20))
        b = b.fuse(p.intersect(slab([(0, h), (o, h), (o, h - .6), (o - 2, h - 2.6), (0, h - 2.6)], 0, 20)))
    for q in np.arange(-h + 1.4, h - 1, 1.9):          # grooves for the fingertip; not on the leaf, and wide lands between, for grip on the bed
        b = b.cut(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(q - .45, zb + .01), (q, zb - .45), (q + .45, zb + .01)]).close().extrude(9 + x0 - K["slit"]).val())
    b = b.fuse(cq.Solid.makeCylinder(K["pin"]/2, ZB - LO + .05, V(K["pinAt"], 0, LO + .05)))
    return b.clean().translate(V(0, s, 0))


def house_plan(r0=2.2, r1=1.0, end=None):
    """The housing for the rails, outer corners rounded; less at +y, where the block stands that stops the button."""
    a, b, e = K["earFrom"], end or K["earTo"], K["edge"]
    arc = lambda x, y, q, t0, t1: [(x + q*math.cos(t), y + q*math.sin(t)) for t in np.linspace(t0, t1, 9)]
    return [(WALL - .6, a), *arc(e - r0, a + r0, r0, -math.pi/2, 0), *arc(e - r1, b - r1, r1, 0, math.pi/2), (WALL - .6, b)]


def body(end=None):
    return slab(house_plan(end=end), 0, ZT).cut(box(0, K["inner"] + 2, Y_SHUT + 3, 20, ZB, 20))          # no thin fin beside the wall at the open end


def rim_plan(rim, sites, blend=30.0, h=.2):
    """Outline of the rim with the housings blended in by wide curves: near them, hollows are filled up to this radius. `rim`: the plain rim's outline.
    Worked out on a distance map with points `h` apart."""
    places = []
    for q in sites:          # a site may bring the outline of another kind of housing
        house = np.array(q.get("house") or house_plan())
        a = math.radians(q["angle"])
        x, y = house[:, 0], house[:, 1]*q.get("hand", 1)
        places.append(np.c_[q["p"][0] + x*math.cos(a) - y*math.sin(a), q["p"][1] + x*math.sin(a) + y*math.cos(a)])
    rim = np.asarray(rim, float)

    def dense(p, step=.03):
        n = np.roll(p, -1, 0) - p
        return np.concatenate([a + np.linspace(0, 1, max(2, int(np.hypot(*d)/step)), endpoint=False)[:, None]*d for a, d in zip(p, n)])

    m = blend + 14
    X, Y = np.arange(rim[:, 0].min() - m, rim[:, 0].max() + m, h), np.arange(rim[:, 1].min() - m, rim[:, 1].max() + m, h)
    g = np.stack(np.meshgrid(X, Y), -1).reshape(-1, 2)
    far = lambda p: cKDTree(dense(p)).query(g, workers=-1)[0]
    signed = lambda p: far(p)*np.where(Path(p).contains_points(g), -1, 1)
    both = np.minimum.reduce([signed(rim), *map(signed, places)])
    line = lambda field, at: [c for c in contour_generator(X, Y, field.reshape(len(Y), len(X))).lines(at)]
    grown = max(line(both, blend), key=len)[:-1]
    filled = blend - np.where(both < blend, far(grown), -far(grown))
    w = np.clip(1.6 - np.minimum.reduce([np.hypot(*(g - p.mean(0)).T) for p in places])/16, 0, 1)
    out = max(line(both + (np.minimum(filled, both) - both)*w*w*(3 - 2*w), 0), key=len)[:-1]
    keep, tol = [out[0]], .012          # drop points that change nothing
    last = 0
    for i in range(2, len(out)):
        d = out[i] - out[last]
        mid = out[last + 1:i] - out[last]
        if np.abs(d[0]*mid[:, 1] - d[1]*mid[:, 0]).max()/max(np.hypot(*d), 1e-9) > tol or i - last > 25:
            last = i - 1
            keep.append(out[last])
    return keep


def cuts(end=None):
    """`end`: the rails and the barb's lane run on to there, open: for the version with an end plug."""
    g, n = K["gap"], K["nose"]/2
    open_tail = TAIL + K["travel"]
    pocket = prism([(WALL - .6, K["roof"]), (open_tail + .12, K["roof"]), (open_tail + .12, K["high"] - .75 + .12), (K["outer"] + g, ZB - g + .02), (K["outer"] + g, ZB + .1), (WALL - .6, ZB + .1)], -n - .15, YB + .15)
    window = box(-3, WALL + .1, -n - .15, YB + .15, K["roof"], K["high"] + .34)
    a, b, i, o = Y_OPEN - K["half"] - K["endGap"], K["earTo"] + 2*K["half"] + .3, K["inner"] + K["slant"] - g, K["outer"] - K["slant"] + g
    groove = prism(rail(g), a, b).intersect(box(-9, 40, a, b, 0, ZT + .01)).fuse(box(i, o, a, b, ZT - .1, K["bottom"] + .3))
    # the barb runs in this lane, open to the blade's side. Its end is a solid block as high as the housing; a low hill in the middle makes the click
    q, y0, y1 = K["barb"] + .12, Y_OPEN + BARB_Y - 2.2, (end + 1 if end else Y_SHUT + BARB_Y + K["endGap"])
    lane = prism([*flank(q, 20), (LEAF_X - .3, 20)], y0, y1)
    h, m, o = K["ridge"] + .12, (Y_OPEN + Y_SHUT)/2 + BARB_Y - .6, LEAF_X + q
    w = STROKE/2 - .6 - h - .08          # the hill touches the flat top of the barb, 1.2 long
    hill = slab([(o - h, m - w), (o - h, m + w), (o + .9, m + w + h + .9), (o + .9, m - w - h - .9)], ZB + K["flank"] + K["slant"] + .05, 20)
    # the pin's way in
    channel = box(K["pinAt"] - K["pin"]/2 - .15, K["pinAt"] + K["pin"]/2 + .15, 0, K["earTo"] + K["half"] + 1.2, K["roof"], ZB + .1)
    return [pocket, window, groove, lane.cut(hill), channel]


def click(leaf=K["leaf"], mu=.35):
    """The leaf as a beam, 4 high, E 2000. `once`: pressed in fully when the button is put in."""
    ln, h, d = K["leafLength"] - .5, K["bottom"] - ZB, K["ridge"]
    f = 3*2000*(h*leaf**3/12)/ln**3*d
    return dict(leaf=leaf, push_N=round(f*((1 + mu)/(1 - mu) + mu), 1), strain_pct=round(150*leaf*d/ln**2, 2), strain_once_pct=round(150*leaf*(K["barb"] - K["gap"])/ln**2, 2))

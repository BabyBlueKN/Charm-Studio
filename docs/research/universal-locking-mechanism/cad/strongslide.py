"""The sideways slide after the trial of plate 13, where the bolt bound both ways and was flimsy. Two parts, a button and a bolt. What is different:

1. The drive is turned round. The bolt is a solid bar with a slanted groove across its top; a slanted rib under the button runs in it. So the push always comes
   near the middle of the bolt and does not twist it, and the bolt has no open arms. The slant is 0.6 instead of 1.4: a steep one pushes the bolt more
   sideways than forwards. See bind.py.
2. The pocket is closed at both ends, so the button meets a solid wall each way.
3. The button is pressed in once, for good. A relief cut along its middle leaves a leaf on the rim's side that can give way. Both ledges of the pocket run
   through without a gap, and so does the button's foot on the blade's side. Where they hold, feet and ledges are square. The button goes in a little
   outwards, so that the stiff foot passes the blade's ledge while the leaf gives way; at the very end it moves inwards under the ledge, and the long foot on
   the leaf springs out under the other one. In its place the leaf presses lightly against the rim's ledge, which keeps the button towards the blade.
4. The button's only chamfer on its feet is at the bottom edge on the rim's side. `cuts(counter=True)` gives the housing a matching one on top of the ledge on the
   rim's side; without it the ledges are square all round.

`pin=True` gives the version without the rib, to compare: a round pin under the button's stiff half runs in the same slanted groove. The pin moves along the
whole groove, so the bolt is wider behind the cutter's wall, and the housing sits SHIFT along the rim from the bolt's nose. The button is otherwise the same.

Frame as in parts.py. `s`: the button's place along the rim, from Y_OPEN to Y_SHUT. The bolt's middle is at y = 0.
"""
import math

import cadquery as cq
import numpy as np

import bind
from parts import GAP, P, V, WALL, box, slab
from sideslide import prism

K = P["strong"]
TIP, Q, N = GAP - K["reach"], K["slope"], K["nose"]/2
STROKE = K["travel"]/Q
Y_OPEN, Y_SHUT = -STROKE/2, STROKE/2
ZB, ZT, LO, TOP = K["z0"], K["railTop"], K["low"], K["thick"]
IN, OUT = K["neckFrom"], K["neckTo"]          # between the ledges, less the room
FACE = OUT - K["back"]          # the button's outer side, set back by what it moves outwards on the way in
FI, FO = IN - K["lip"], FACE + K["barb"]          # its feet
ASIDE = K["lip"] - K["gap"] + .01          # how far outwards the button goes on its way in
HOLD = ZB + K["feet"]          # the flat top of the feet; the ledges are flat too, K["under"] above it
LANE = ZT - .7
HALF = K["rib"]/2*math.hypot(1, Q)          # half the rib, measured along x
RIB_FROM, RIB_TO = IN - K["lip"] + K["ribRoom"], OUT - K["back"] - K["ribRoom"]          # the rib stops short of the button's sides, clear of the ledges and the walls
XC = K["ribAt"]          # the groove's middle in the bolt, drawn shut
TAIL = XC + Q*N + HALF + K["slotGap"]*math.hypot(1, Q) + K["web"]
RC = K["recess"]          # where the bolt's back end goes when it is drawn back: the room there, and the bevels on the bolt that lead it in
EDGE = TAIL + K["travel"] + RC["behind"] + .6
BACK, FRONT = K["from"], K["to"]          # the button's ends, seen from its middle
A0, B0 = Y_OPEN + BACK - K["endGap"], Y_SHUT + FRONT + K["endGap"]          # the pocket's ends
START, END = A0 - K["wall"], B0 + K["wall"]
ROOT, TIP_Y = K["root"], BACK + .1          # the leaf: rooted in the button's stiff half, free at -y
BUMP_Y = TIP_Y + .95
LEAVES = dict(soft=.6, normal=.7, firm=.8)


PIN = K["pin"]
PY0, PY1, HIGH, PR = PIN["first"], PIN["first"] + STROKE, PIN["side"], PIN["radius"]          # where the pin stands along the rim, open and shut; the bolt's wide side
SHIFT = PY0 - Y_OPEN - PIN["along"]
PIN_TAIL = PIN["at"] + Q*(HIGH - PY1) + (PR + K["slotGap"])*math.hypot(1, Q) + PIN["web"]
PIN_EDGE = PIN_TAIL + K["travel"] + RC["behind"] + .6


def tail(pin=False):
    return PIN_TAIL if pin else TAIL


def edge_at(pin=False):
    return PIN_EDGE if pin else EDGE


def drawn_back(s):
    return min(max((Y_SHUT - s)*Q, 0), K["travel"])


def strip(half, y0, y1, yc):
    """Along the slant, `half` wide each way along x; its middle is at XC for y = yc."""
    return [(XC + Q*(y0 - yc) - half, y0), (XC + Q*(y0 - yc) + half, y0), (XC + Q*(y1 - yc) + half, y1), (XC + Q*(y1 - yc) - half, y1)]


def flared_strip(half, y0, y1, yc, z, h):
    """As `strip`, growing outwards on both sides at 45 degrees from z up to z + h."""
    ring = lambda e, at: cq.Wire.makePolygon([V(x, y, at) for x, y in strip(half + e, y0, y1, yc)], close=True)
    return cq.Solid.makeLoft([ring(0, z), ring(h*math.hypot(1, Q), z + h)], True)


def flared(pts, z, h):
    """Outline `pts` at z, growing outwards at 45 degrees up to z + h."""
    return cq.Workplane("XY", origin=(0, 0, z)).polyline(pts).close().extrude(h, taper=-45).val()


def bolt(s=Y_SHUT, pin=False):
    n, b, x0, TAIL = N, .5, GAP + .05, tail(pin)
    e, f, t = RC["bevel"], RC["bevelLow"], HIGH if pin else n
    s0 = slab([(TIP + b, -n), (TIP, -n + b), (TIP, n - b), (TIP + b, n), *([(PIN["shoulder"], n), (PIN["shoulder"], HIGH)] if pin else []), (TAIL - e, t), (TAIL, t - e), (TAIL, f - n), (TAIL - f, -n)], LO, TOP)
    z1 = K["high"]
    s0 = s0.intersect(prism([(TIP, LO + b), (TIP + b, LO), (TAIL, LO), (TAIL, TOP - e), (TAIL - e, TOP), (x0 + TOP - z1, TOP), (x0, z1), (TIP + b, z1), (TIP, z1 - b)], -20, 20))
    if pin:
        r, at = PR + K["slotGap"], lambda y: PIN["at"] + Q*(y - PY1)
        line, a = strip(r*math.hypot(1, Q), PY0 - .3, 9, 0), PY0 - .3
        u, v = r/math.hypot(1, Q), r*Q/math.hypot(1, Q)          # across the groove, so that its end is round
        line = [(at(a) + u, a - v), (at(9) + u, 9 - v), (at(9) - u, 9 + v), (at(a) - u, a + v)]
        c = lambda z, r1, h: cq.Solid.makeCone(r, r1, h, V(at(a), a, z))
        return s0.cut(slab(line, K["grooveFloor"], 9), cq.Solid.makeCylinder(r, 9, V(at(a), a, K["grooveFloor"])), flared(line, ZB - K["flare"] - .04, .5), c(ZB - K["flare"] - .04, r + .5, .5)).clean().translate(V(drawn_back(s), 0, 0))
    w = HALF + K["slotGap"]*math.hypot(1, Q)
    return s0.cut(slab(strip(w, -9, 9, 0), K["grooveFloor"], 9), flared_strip(w, -9, 9, 0, ZB - K["flare"] - .04, .5)).clean().translate(V(drawn_back(s), 0, 0))


def way(d):
    """Where the button is on its way in, d above its place: out while it rises the last bit of room, then straight up."""
    return V(ASIDE*min(d/K["under"], 1), 0, d)


def bent(y):
    """How far the leaf is out of the way at y, as a part of what it is at its tip."""
    u = np.clip((ROOT - y)/(ROOT - TIP_Y), 0, 1)
    return (3*u*u - u**3)/2


def pad(y):
    """The leaf is thicker towards its tip: there it presses lightly against the ledge, and the long foot does not stick out far from it, which prints better."""
    return (K["back"] + K["gap"] + K["press"])*np.minimum(1, 1.6*bent(y))


def long_foot():
    """On the leaf, deeper towards the tip, as the leaf bends. Chamfered below, so that it springs aside on the way in; flat on top."""
    b, ys = K["barb"], np.linspace(TIP_Y, ROOT - 1, 12)
    plan = lambda d, z0, z1: slab([(FACE - .3, ys[0]), *[(FACE + x, y) for y, x in zip(ys, d)], (FACE - .3, ys[-1])], z0, z1)
    side = prism([(FACE - .3, ZB), (FACE + .05, ZB), (FO, HOLD - .2), (FO, HOLD), (FACE - .3, HOLD)], BACK, FRONT)
    return side.intersect(plan(b*bent(ys), 0, 20)).fuse(plan(pad(ys), HOLD - .2, K["bottom"]))


def button(s=Y_SHUT, leaf=K["leaf"], bump=True, barb=True, pin=False):
    """Printed upside down, the rib or the pin up. Without `barb`: as if the leaf were bent out of the way."""
    e, zb, g, a, c = .4, K["bottom"], K["slit"], BACK, FRONT
    b = prism([(FI, ZB), (FACE, ZB), (FACE, zb - e), (FACE - e, zb), (IN + e, zb), (IN, zb - e), (IN, HOLD), (FI, HOLD)], a, c)
    b = b.intersect(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(a, 0), (a, zb - e), (a + e, zb), (c - e, zb), (c, zb - e), (c, 0)]).close().extrude(30).val())
    x0 = FACE - leaf
    b = b.cut(box(x0 - g, x0, a - 1, ROOT - g/2, 0, 20), cq.Solid.makeCylinder(g/2, 20, V(x0 - g/2, ROOT - g/2, 0)), box(x0 - .1, 20, a - 1, TIP_Y, 0, 20))
    for q in np.arange(a + 1.2, c - .8, 1.9):
        b = b.cut(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(q - .45, zb + .01), (q, zb - .45), (q + .45, zb + .01)]).close().extrude(9 + x0 - g).val())
    if barb:
        b = b.fuse(long_foot())
    if bump:
        t, q, y = OUT + K["bump"], OUT + K["bump"] - FACE, BUMP_Y
        side = prism([(FACE - .3, ZT - .6), (t, ZT - .6), (t, ZT - .15), (FACE, ZT - .15 + q), (FACE - .3, ZT - .15 + q)], y - 2, y + 2)
        plan = slab([(FACE - .3, y - .25 - q), (FACE, y - .25 - q), (t, y - .25), (t, y + .25), (FACE, y + .25 + q), (FACE - .3, y + .25 + q)], 0, 20)
        b = b.fuse(side.intersect(plan).intersect(box(0, 20, TIP_Y, c, 0, 20)))
    if pin:
        z, f, at = K["grooveFloor"] + .1, K["flare"], lambda z: V(PIN["at"], PIN["along"], z)
        stud = cq.Solid.makeCone(PR - .2, PR, .2, at(z)).fuse(cq.Solid.makeCylinder(PR, ZB + .05 - z - .2, at(z + .2)), cq.Solid.makeCone(PR, PR + f, f, at(ZB - f)).fuse(cq.Solid.makeCylinder(PR + f, .05, at(ZB))).intersect(box(0, 20, -20, FRONT - K["ribRoom"], 0, 20)))
        return b.fuse(stud).clean().translate(V(0, s + SHIFT, 0))
    at = (HALF, -9, 9, Y_OPEN)          # longer than needed, cut to length next
    rib = slab(strip(*at), K["grooveFloor"] + .1, ZB + .05).fuse(flared_strip(*at, ZB - K["flare"], K["flare"] + .05)).intersect(box(RIB_FROM, RIB_TO, a, c - K["ribRoom"], 0, 20))
    return b.fuse(rib.cut(box(x0 - K["ribOff"], 20, -20, ROOT, 0, 20))).clean().translate(V(0, s, 0))


def house_plan(r=1.6, pin=False):
    e, START, END = edge_at(pin), *(v + (SHIFT if pin else 0) for v in (A0 - K["wall"], B0 + K["wall"]))
    arc = lambda x, y, q, t0, t1: [(x + q*math.cos(t), y + q*math.sin(t)) for t in np.linspace(t0, t1, 9)]
    return [(WALL - .6, START), *arc(e - r, START + r, r, -math.pi/2, 0), *arc(e - r, END - r, r, 0, math.pi/2), (WALL - .6, END)]


def body(pin=False):
    return slab(house_plan(pin=pin), 0, ZT)


def cuts(counter=False, pin=False):
    """`counter`: a chamfer on top of the ledge on the rim's side, at the slant of the button's. Otherwise all ledges are square."""
    g, n, e = K["gap"], N + .15, OUT + K["gap"]
    lo, hi, mouth, end = -N, HIGH if pin else N, FO + g, tail(pin) + K["travel"] + RC["behind"]
    pocket = box(-3, mouth, -n, hi + .15, K["roof"], TOP + .14)          # for the bolt, and its window in the wall
    # behind the button the bolt's end goes into a wide, sloping opening of the well: nothing it has to find. The track below the well's floor, as tight as in front, runs on to the end and guides it all the way
    a, d, z = RC["beside"], SHIFT if pin else 0, TOP + RC["above"]
    m0, m1 = max(lo - RC["mouth"], A0 + d), min(hi + RC["mouth"], B0 + d)
    ceiling = prism([(mouth - .1, K["grooveFloor"]), (mouth - .1, HOLD + K["under"]), (mouth, HOLD + K["under"]), (mouth + HOLD + K["under"] - z, z), (end, z), (end, K["grooveFloor"])], -30, 30)
    pocket = pocket.fuse(box(mouth, end, -n, hi + .15, K["roof"], K["grooveFloor"]),
                         slab([(mouth - .1, m0), (mouth, m0), (end, lo - a), (end, hi + a), (mouth, m1), (mouth - .1, m1)], 0, 20).intersect(ceiling))
    well = box(FI - g, FO + g, A0, B0, K["grooveFloor"], HOLD + K["under"]).fuse(box(IN - g, e, A0, B0, ZB, 30))
    # the bump's lane lies above the ledge's lower part, which stays whole. The hill makes the click; its top slopes, so that the button can be pressed in
    o, y = OUT + K["bump"] + .12, BUMP_Y
    lane = box(OUT, o, Y_OPEN + y - .85, Y_SHUT + y + .85, LANE, 30)
    h, u0, u1 = K["ridge"] + .12, Y_OPEN + y + .25 + K["ridge"] + .06, Y_SHUT + y - .25 - K["ridge"] - .06
    hill = slab([(o - h, u0), (o - h, u1), (o + .5, u1 + h + .5), (o + .5, u0 - h - .5)], 4, 20).intersect(prism([(o - h, 4), (o + 1, 4), (o + 1, ZT + 1), (o - h + .5, ZT), (o - h, ZT - .5)], -30, 30))
    w, q = K["leadWide"], ZT - K["leadHigh"]
    more = [prism([(e - .1, q), (e, q), (e + w, ZT), (e + w, ZT + .1), (e - .1, ZT + .1)], A0, B0).cut(hill)] if counter else []
    return [pocket, *[x.translate(V(0, SHIFT if pin else 0, 0)) for x in (well, lane.cut(hill), *more)]]


def beam(leaf, at):
    """The leaf pressed at `at`, E 2000: N per mm there, and the bend at its root in % per mm."""
    y = np.linspace(at, ROOT, 400)
    t, h = leaf + pad(y), K["bottom"] - ZB
    k = 1/(np.trapezoid((y - at)**2/(2000*h*t**3/12), y))
    return k, 100*k*(ROOT - at)*leaf/2/(2000*h*leaf**3/12)


def click(leaf=K["leaf"], mu=.35):
    (n, e), d = beam(leaf, BUMP_Y), K["ridge"]
    return dict(leaf=leaf, push_N=round(n*d*((1 + mu)/(1 - mu) + mu), 1), strain_pct=round(e*d, 2))


def rib_in_groove(s, e):
    """From where to where along the rim one side of the rib (e: -HALF the side to the stamp, HALF the other) lies in the bolt's groove."""
    y = lambda x: (x - e - XC)/Q + Y_OPEN + s
    return max(-N, y(RIB_FROM)), min(N, y(RIB_TO), FRONT - K["ribRoom"] + s)


def drive(mu, pin=False):
    """Push on the button per newton that holds the nose back, going out and coming back: (at best, at worst) over all places; None: it binds. See bind.py."""
    res = []
    for w in (1, -1):
        r = []
        for s in np.linspace(Y_OPEN, Y_SHUT, 7):
            front = max(TIP, GAP - drawn_back(s))
            if pin:
                c, m = math.hypot(1, Q), (PIN["at"] - drawn_back(s), s + SHIFT + PIN["along"])
                at = [(m[0] - w*PR/c, m[1] + w*PR*Q/c)]
                r += [bind.push(Q, (-N, front, PIN_TAIL - RC["bevelLow"]), (HIGH, max(PIN["shoulder"], front), PIN_TAIL - RC["bevel"]), at, mu, w, t, TIP) for t in (-N, 0, N)]
                continue
            rib = [(XC + Q*y + e, y, f) for f, e in ((1, -HALF), (-1, HALF)) for y in rib_in_groove(s, e)]
            r += [bind.push(Q, (-N, front, TAIL - RC["bevelLow"]), (N, front, TAIL - RC["bevel"]), rib, mu, w, t, TIP) for t in (-N, 0, N)]
        res.append(None if None in r else [max(a for a, _ in r), max(b for _, b in r)])
    return res


def pushed_back(mu, leaf=K["leaf"]):
    """Push on the nose, N, that slides the button back over its click; None: friction holds it whatever the push."""
    slide = (Q - mu)/(1 + mu*Q) - mu
    return None if slide <= 0 else round(click(leaf)["push_N"]/slide)


def rib_holds(mu=.35, upright=21.0, pin=False):
    """Push on the button, N, at which the rib or the pin starts to bend over with the bolt blocked: across the layers, at the top of its wider root, with the shortest
    stretch in the groove and the load spreading at 45 degrees."""
    arm = (TOP + K["grooveFloor"] + .1)/2
    arm = ZB - K["flare"] - min(arm, (K["grooveFloor"] + .1 + ZB - K["flare"])/2)
    if pin:
        return round(upright*math.pi*PR**3/4/arm*(Q + mu)/math.hypot(1, Q))
    long = min(b - a for s, e in ((Y_SHUT, -HALF), (Y_OPEN, HALF), (Y_OPEN, -HALF), (Y_SHUT, HALF)) for a, b in [rib_in_groove(s, e)])*math.hypot(1, Q) + arm
    return round(upright*long*K["rib"]**2/6/arm*(Q + mu)/math.hypot(1, Q))


def web_holds(pin=False, upright=21.0):
    """Push on the button, N, at which the bolt's wall behind the groove starts to give when unlocking: a wall standing on the groove's floor, pushed
    across the layers, over the length the rib or pin presses on, spreading at 45 degrees."""
    high, t = TOP - K["grooveFloor"], PIN["web"] if pin else K["web"]
    long = (2*PR if pin else 2*N - .4) + high
    return round(upright*long*t*t/6/high*(1 - .35*Q)/math.hypot(1, Q))


def wall_holds(flat=35.0, upright=21.0):
    """Push on the button, N, at which the pocket's end wall starts to give: held at both sides like a beam, and at its foot like a shelf."""
    wide, high, t = OUT - IN + .2, ZT - K["grooveFloor"], K["wall"]
    return round(flat*(high*t*t/6)*12/wide + upright*(wide*t*t/6)/(high/2))


def snap(leaf=K["leaf"], mu=.35, flat=35.0):
    """Pressing the button in, once: the leaf's tip gives way to the ledge. And the pull, N, at which the long foot's side starts to give: the ledge as a
    shelf, and the leaf bent upwards at its root."""
    under = FO - OUT - K["gap"]          # at rest
    d, ln, h, wide = under + ASIDE, ROOT - TIP_Y, K["bottom"] - ZB, 3.0
    (n, e), t = beam(leaf, TIP_Y), (HOLD - .2 - ZB)/(K["barb"] - .05)
    f = n*d
    return dict(leaf=leaf, tip_gives_way_mm=round(d, 2), strain_once_pct=round(e*d, 2), press_in_N=round(f*(1 + mu*t)/(t - mu), 1), foot_under_the_ledge_mm=round(under, 2),
                and_when_lifted_mm=round(d, 2), ledge_gives_N=round(flat*wide*(LANE - HOLD - K["under"])**2/6/(d/2 + .05)), leaf_gives_N=round(flat*leaf*h*h/6/(ln - wide/2)))

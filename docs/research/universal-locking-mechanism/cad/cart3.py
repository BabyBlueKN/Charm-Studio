"""Plate 19, after plate 18 failed: plate 17's slide (cartslide.py) with the owner's changes.

1. No spring arms and no channels beside them at the cover's ends. Each end wall is itself the spring: 1.2 thick, held only at the blade's rail, free
   0.3 short of the outer rail, with a barb on its outer face that clicks under a notch in the pocket. It bends sideways, along the printed layers, into
   the room where the button travels; so the cover goes in with the button in the middle, and with the button at either end the walls cannot bend.
   The end wall is also the button's stop, backed by the pocket's end wall.
2. A closed top: a skin over each end, 0.3 above the end wall. The cover is printed right side up, so that the skin bridges over the end walls; the
   ledges' undersides are therefore 45 degree slopes, which print without support, and the button's flanges are sloped to match. The slopes also centre
   the button, so its fit can be close: 0.06 under the ledges, 0.08 at the sides.
3. Ledges 1.0 instead of 1.5; with the shorter ends the cover is 1.0 narrower and 3.3 shorter.
4. The window 0.5 lower than plate 17 (2.3 instead of 2.8), not 1 as on plate 18. The bolt is 2.06 thick all along and goes in through it from the
   stamp's side. Track and window 0.10 wider than the bolt each side; looser bolts with 0.15 are marked with a pit.
Also from plate 18: a lighter click (bump 0.3).

Frame as in parts.py. `s`: the button's place along the rim, from Y_OPEN to Y_SHUT. The bolt's middle is at y = 0.
"""
import math

import cadquery as cq
import numpy as np

import bind
from parts import GAP, P, V, WALL, box, slab
from sideslide import prism

K = P["cartridge3"]
g = K["gap"]
TIP, Q, N = GAP - K["reach"], K["slope"], K["nose"]/2
STROKE = K["travel"]/Q
Y_OPEN, Y_SHUT = -STROKE/2, STROKE/2
ZF, ZB, LO, TOP, D = K["floor"], K["z0"], K["low"], K["thick"], K["deep"]          # the pocket's floor, the button's underside, the bolt
HOLD = ZB + K["flange"]          # the top of the button's flanges
VG = K["ledgeGap"]*math.sqrt(2)          # the 45 degree slopes, ledgeGap apart
ZT = K["railTop"]

CX0 = WALL + g          # the cover's side towards the stamp
BR = CX0 + K["bladeRail"]
FL0 = BR + g          # the button's flanges
FL1 = FL0 + K["grip"] + 2*K["ledge"]
GR0, GR1 = FL0 + K["ledge"], FL1 - K["ledge"]          # its grip, between the ledges
LEDGE = HOLD - g + VG          # the outer ledge's flat underside, over the beam
ARM_TOP = LEDGE - K["beamRoom"]          # the beam's top
BM0 = FL1 + g          # the beam
BM1 = BM0 + K["beam"]
OR0 = BM1 + K["slit"]          # the outer rail
CX1 = OR0 + K["outerRail"]

HALF = K["rib"]/2*math.hypot(1, Q)
RIB_FROM = BR + .05 + .15 + K["flare"]          # its lane clears the blade's rail
RIB_TO = FL1 - K["ribRoom"]
XC = RIB_FROM + .2
TAIL = XC + Q*N + HALF + K["slotGap"]*math.hypot(1, Q) + K["web"]
RC = K["recess"]
RECESS_END = TAIL + K["travel"] + RC["behind"]
LANE_X = (RIB_FROM - K["flare"] - .15, RIB_TO + K["flare"] + .15)

BACK, FRONT = K["from"], K["to"]
A0, B0 = Y_OPEN + BACK - K["endGap"], Y_SHUT + FRONT + K["endGap"]          # where the button can go: the end walls' inner faces
CY0, CY1 = A0 - K["bridge"], B0 + K["bridge"]
TIP_X = OR0 - K["tipSlit"]          # the end walls' free ends
WALL_TOP = ZT - K["skin"] - K["skinGap"]
Y0, Y1 = A0 + K["beamGap"], B0 - K["beamGap"]          # the ledges and the beam, clear of the end walls as they bend in
YB = (A0 + B0)/2          # the beam's bump
U_OPEN, U_SHUT = YB - Y_OPEN, YB - Y_SHUT          # the notches in the button that it drops into
EDGE = max(CX1 + g + K["sideWall"], RECESS_END + K["backWall"])
START, END = CY0 - g - K["wallEnd"], CY1 + g + K["wallEnd"]


def drawn_back(s):
    return min(max((Y_SHUT - s)*Q, 0), K["travel"])


def strip(half, y0, y1, yc):
    return [(XC + Q*(y0 - yc) - half, y0), (XC + Q*(y0 - yc) + half, y0), (XC + Q*(y1 - yc) + half, y1), (XC + Q*(y1 - yc) - half, y1)]


def flared_strip(half, y0, y1, yc, z, h):
    ring = lambda e, at: cq.Wire.makePolygon([V(x, y, at) for x, y in strip(half + e, y0, y1, yc)], close=True)
    return cq.Solid.makeLoft([ring(0, z), ring(h*math.hypot(1, Q), z + h)], True)


def bolt(s=Y_SHUT, loose=0.0):
    """Printed on its side. 2.06 thick all along; it goes in through the window from the stamp's side. `loose`: that much narrower each side, with a pit."""
    n, b, x0 = N - loose, .5, GAP + .05
    e, f = RC["bevel"], RC["bevelLow"]
    s0 = slab([(TIP + b, -n), (TIP, -n + b), (TIP, n - b), (TIP + b, n), (TAIL - e, n), (TAIL, n - e), (TAIL, f - n), (TAIL - f, -n)], LO - D, TOP)
    z1 = K["high"]
    s0 = s0.intersect(prism([(TIP, LO + b), (TIP + b, LO), (TAIL, LO), (TAIL, TOP - e), (TAIL - e, TOP), (x0 + TOP - z1, TOP), (x0, z1), (TIP + b, z1), (TIP, z1 - b)], -20, 20))
    w = HALF + K["slotGap"]*math.hypot(1, Q)
    s0 = s0.cut(slab(strip(w, -9, 9, 0), K["grooveFloor"], 9), flared_strip(w, -9, 9, 0, ZB - K["flare"] - .04, .5))
    if loose:
        s0 = s0.cut(cq.Solid.makeCylinder(.4, 1, V(TAIL - .6, n - 1, TOP - .4)))
    return s0.clean().translate(V(drawn_back(s), 0, 0))


def notch_cut(u):
    d = K["bump"] + .05
    return slab([(FL1 + .01, u - .75), (FL1 - d, u), (FL1 + .01, u + .75)], ZB - 1, HOLD + 1)


def button(s=Y_SHUT):
    """Printed standing on its end. Solid, with two notches for the click on the rim's side. The flanges' tops slope up 45 degrees towards the grip."""
    e, zb, a, c, L = .4, K["bottom"], BACK, FRONT, K["ledge"]
    b = box(FL0, FL1, a, c, ZB, HOLD).fuse(prism([(FL0, HOLD - .01), (GR0 + .01, HOLD - .01), (GR0 + .01, HOLD + L)], a, c), prism([(GR1 - .01, HOLD - .01), (FL1, HOLD - .01), (GR1 - .01, HOLD + L)], a, c),prism([(GR0, ZB), (GR1, ZB), (GR1, zb - e), (GR1 - e, zb), (GR0 + e, zb), (GR0, zb - e)], a, c))
    b = b.intersect(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(a, 0), (a, zb - e), (a + e, zb), (c - e, zb), (c, zb - e), (c, 0)]).close().extrude(30).val())
    for q in np.arange(a + 1.2, c - .8, 1.9):
        b = b.cut(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(q - .45, zb + .01), (q, zb - .45), (q + .45, zb + .01)]).close().extrude(30).val())
    b = b.cut(notch_cut(U_OPEN)).cut(notch_cut(U_SHUT))
    at = (HALF, -9, 9, Y_OPEN)
    rib = slab(strip(*at), K["grooveFloor"] + .1, ZB + .05).fuse(flared_strip(*at, ZB - K["flare"], K["flare"] + .05)).intersect(box(RIB_FROM, RIB_TO, a, c - K["ribRoom"], 0, 20))
    return b.fuse(rib).clean().translate(V(0, s, 0))


def barb(end):
    """On the outer face of the end wall near its free end (end = 1: +y), bevelled below so that it springs in, flat on top."""
    h, z = K["barb"], ZF
    prof = cq.Workplane("YZ", origin=(TIP_X - .1 - K["barbLong"], 0, 0)).polyline([(0, z), (h, z + .4), (h, z + .7), (0, z + .7)]).close().extrude(K["barbLong"]).val()
    return prof.translate(V(0, CY1, 0)) if end > 0 else prof.mirror("XZ").translate(V(0, CY0, 0))


def ledges():
    """The blade side's ledge slopes up from its rail; the outer one is flat over the beam (bridged in printing), then slopes up over the flange."""
    L, y0, y1 = K["ledge"], Y0, Y1
    blade = prism([(BR - .01, HOLD - g + VG), (GR0 - g, HOLD + L - g + VG), (GR0 - g, ZT), (BR - .01, ZT)], y0, y1)
    outer = prism([(OR0 + .01, LEDGE), (FL1 + g, LEDGE), (GR1 + g, HOLD + L - g + VG), (GR1 + g, ZT), (OR0 + .01, ZT)], y0, y1)
    return blade.fuse(outer)


def cover(barbs=True):
    """Printed right side up. Two rails, the ledges between the end walls, an end wall at each end held at the blade's rail only, a skin closing each end
    over its wall, and the beam with its bump, held at the outer rail."""
    t = ZT - K["skin"]
    s = box(CX0, BR, CY0, CY1, ZF, ZT).fuse(box(OR0, CX1, CY0, CY1, ZF, ZT), ledges(),
                                             box(BR - .01, TIP_X, CY0, A0, ZF, WALL_TOP), box(BR - .01, TIP_X, B0, CY1, ZF, WALL_TOP),
                                             box(CX0, CX1, CY0, A0, t, ZT), box(CX0, CX1, B0, CY1, t, ZT), *[box(x0, x1, A0 - .01, Y0 + .05, t, ZT) for x0, x1 in ((CX0, GR0 - g), (GR1 + g, CX1))],
                                             *[box(x0, x1, Y1 - .05, B0 + .01, t, ZT) for x0, x1 in ((CX0, GR0 - g), (GR1 + g, CX1))],
                                             box(BM0, BM1, Y0, Y1, ZF, ARM_TOP), box(BM1 - .01, OR0 + .01, Y0, Y0 + .3, ZF, ARM_TOP), box(BM1 - .01, OR0 + .01, Y1 - .3, Y1, ZF, ARM_TOP),
                                             slab([(BM0 + .01, YB - .6), (BM0 - K["bump"], YB), (BM0 + .01, YB + .6)], ZF, ARM_TOP))
    if barbs:
        s = s.fuse(barb(1), barb(-1))
    return s.clean()


def house_plan(r=1.6):
    arc = lambda x, y, q, t0, t1: [(x + q*math.cos(t), y + q*math.sin(t)) for t in np.linspace(t0, t1, 9)]
    return [(WALL - .6, START), *arc(EDGE - r, START + r, r, -math.pi/2, 0), *arc(EDGE - r, END - r, r, 0, math.pi/2), (WALL - .6, END)]


def body():
    return slab(house_plan(), 0, ZT)


def cuts():
    n = N + K["side"]
    window = box(-3, WALL + .01, -n, n, K["roof"], TOP + .14)
    track = box(WALL - .01, RECESS_END, -n, n, K["roof"], ZF + .01)
    pocket = box(WALL, CX1 + g, CY0 - g, CY1 + g, ZF, 30)
    lane = box(*LANE_X, A0 - .3, B0 + .3, K["grooveFloor"], ZF + .01)
    x0, x1 = TIP_X - .2 - K["barbLong"], TIP_X
    notches = [box(x0, x1, CY1 + g - .01, CY1 + g + K["barb"] + .12, ZF - .01, ZF + .8), box(x0, x1, CY0 - g - K["barb"] - .12, CY0 - g + .01, ZF - .01, ZF + .8)]
    return [window, track, pocket, lane, *notches]


def way(d):
    """The cover with the button in it, on its way into the pocket, d above its place."""
    return V(0, 0, d)


def rib_in_groove(s, e):
    y = lambda x: (x - e - XC)/Q + Y_OPEN + s
    return max(-N, y(RIB_FROM), BACK + s), min(N, y(RIB_TO), FRONT - K["ribRoom"] + s)


def drive(mu):
    """Push on the button per newton that holds the nose back, going out and coming back: (at best, at worst) over all places; None: it binds. See bind.py."""
    res = []
    for w in (1, -1):
        r = []
        for s in np.linspace(Y_OPEN, Y_SHUT, 7):
            front = max(TIP, GAP - drawn_back(s))
            rib = [(XC + Q*y + e, y, f) for f, e in ((1, -HALF), (-1, HALF)) for y in rib_in_groove(s, e)]
            r += [bind.push(Q, (-N, front, TAIL - RC["bevelLow"]), (N, front, TAIL - RC["bevel"]), rib, mu, w, t, TIP) for t in (-N, 0, N)]
        res.append(None if None in r else [max(a for a, _ in r), max(b for _, b in r)])
    return res


def rib_holds(mu=.35, upright=21.0):
    arm = (TOP + K["grooveFloor"] + .1)/2
    arm = ZB - K["flare"] - min(arm, (K["grooveFloor"] + .1 + ZB - K["flare"])/2)
    long = min(b - a for s, e in ((Y_SHUT, -HALF), (Y_OPEN, HALF), (Y_OPEN, -HALF), (Y_SHUT, HALF)) for a, b in [rib_in_groove(s, e)])*math.hypot(1, Q) + arm
    return round(upright*long*K["rib"]**2/6/arm*(Q + mu)/math.hypot(1, Q))


def web_holds(upright=21.0):
    """Printed on its side, so the push is along the layers: as strong as in the old bolt across them, at least (estimated)."""
    high, t = TOP - K["grooveFloor"], K["web"]
    return round(upright*(2*N - .4 + high)*t*t/6/high*(1 - .35*Q)/math.hypot(1, Q))


def snap_in(E=2000.0, flat=35.0, mu=.35):
    """Pressing the cover in, once, with the button in the middle: each end wall, held at the blade's rail, springs in by the barb and the gap at the barb's
    middle. And the pull at which a barb shears off along its root, both ends together (estimated)."""
    L, t, h, d = TIP_X - BR, K["bridge"], WALL_TOP - ZF, K["barb"] + g
    at = (TIP_X - .1 - K["barbLong"]/2 - BR)/L
    tip = d/(at*at*(3 - at)/2)
    k = 3*E*(h*t**3/12)/L**3
    strain = 3*tip*t/(2*L*L)*100
    push = 2*k*tip*(1 + mu)/(1 - mu)
    shear = 2*flat*.6*K["barbLong"]*.7
    return dict(end_wall_springs_in_mm=round(d, 2), its_free_end_mm=round(tip, 2), strain_once_pct=round(strain, 2), press_in_N=round(push, 1),
                barb_under_the_notch_mm=round(K["barb"] - g, 2), barbs_shear_off_N_estimated=round(shear))


def click(E=2000.0, mu=.35):
    """The beam, held at both ends, pressed at its middle by the bump climbing out of a notch onto the flange."""
    L, t, h = Y1 - Y0, K["beam"], ARM_TOP - ZF
    d = K["bump"] - g
    k = 192*E*(h*t**3/12)/L**3
    return dict(beam_moves_mm=round(d, 2), strain_pct=round(24*d*(t/2)/L**2*100, 2), push_N=round(k*d*((1 + mu)/(1 - mu) + mu), 1))


def stop_holds():
    """The end walls are pressed against the pocket's end walls by the button at the end of its travel: the cutter takes the push."""
    return "backed by the cutter"

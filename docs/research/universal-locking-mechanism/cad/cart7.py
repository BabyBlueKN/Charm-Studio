"""Plate 27: plate 24's slide (cart5.py) changed after the owner's plate 26 test (18 December 2026). Straight rim only. Coordinates as in parts.py. mm.

- The cover is one closed piece: both short end walls join both long rails, full height, so nothing hangs free in printing. It no longer snaps in:
  it fits the pocket with 0.1 around it and is glued there (the owner accepts glue). The pocket has no notches.
- The click is deeper: the beam's bump stands 0.25 into the button's notches after the 0.1 gap (plate 24: 0.13, which the owner found did not hold).
"""
import cart4
import math

import cadquery as cq
import numpy as np

import bind
from parts import GAP, P, V, WALL, box, slab
from sideslide import prism

K = P["cartridge7"]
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


def bolt(s=Y_SHUT):
    return cart4.bolt().translate(V(drawn_back(s), 0, 0))


def notch_cut(u):
    d = K["bump"] - g + .04
    return slab([(FL1 + .01, u - .45), (FL1 - d, u), (FL1 + .01, u + .45)], ZB - 1, HOLD + 1)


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


def end_wall(end, flex=0):
    """Ruled sections approximate cantilever displacement for the insertion check.
    Both the shoulder and its lead-in move with the wall, even at full flex."""
    root, tip = TIP_X - .1 - K["barbLong"], TIP_X - .1
    def section(x, depth=None):
        u = max(0, (x - BR)/(TIP_X - BR))
        y = CY1 - flex*u*u*(3-u)/2
        if depth is None:
            points = [(-K["bridge"], ZF), (0, ZF), (0, WALL_TOP), (-K["bridge"], WALL_TOP)]
        else:
            points = [(-.01, ZF), (depth, ZF + K["barbRise"]),
                      (depth, ZF + K["barbHeight"]), (-.01, ZF + K["barbHeight"])]
        return cq.Wire.makePolygon([V(x, y+d, z) for d,z in points], close=True)
    xs = [BR-.01, (BR+root)/2, root, (root+tip)/2, tip, TIP_X]
    wall = cq.Solid.makeLoft([section(x) for x in xs], True)
    hook = cq.Solid.makeLoft([section(x, K["barbRoot"] + (x-root)/K["barbLong"]*(K["barb"]-K["barbRoot"])) for x in xs[2:5]], True)
    part = wall.fuse(hook).clean()
    return part if end > 0 else part.mirror("XZ").translate(V(0, CY0+CY1, 0))


def ledges():
    """The blade side's ledge slopes up from its rail; the outer one is flat over the beam (bridged in printing), then slopes up over the flange."""
    L, y0, y1 = K["ledge"], Y0, Y1
    blade = prism([(BR - .01, HOLD - g + VG), (GR0 - g, HOLD + L - g + VG), (GR0 - g, ZT), (BR - .01, ZT)], y0, y1)
    outer = prism([(OR0 + .01, LEDGE), (FL1 + g, LEDGE), (GR1 + g, HOLD + L - g + VG), (GR1 + g, ZT), (OR0 + .01, ZT)], y0, y1)
    return blade.fuse(outer)


def cover(flex=0, click=True):
    """Printed right side up. One closed frame: two rails and two full-height end walls, the ledges between the end walls, and the beam with its bump,
    held at the outer rail. flex is kept for the checks' sake and ignored: nothing in the frame bends."""
    L, y0, y1 = K["ledge"], A0 - .01, B0 + .01
    blade = prism([(BR - .01, HOLD - g + VG), (GR0 - g, HOLD + L - g + VG), (GR0 - g, ZT), (BR - .01, ZT)], y0, y1)
    outer = prism([(OR0 + .01, LEDGE), (FL1 + g, LEDGE), (GR1 + g, HOLD + L - g + VG), (GR1 + g, ZT), (OR0 + .01, ZT)], y0, y1)
    s = box(CX0, BR, CY0, CY1, ZF, ZT).fuse(box(OR0, CX1, CY0, CY1, ZF, ZT), blade, outer,
                                             box(CX0, CX1, CY0, A0, ZF, ZT), box(CX0, CX1, B0, CY1, ZF, ZT),
                                             box(BM0, BM1, Y0, Y1, ZF, ARM_TOP), box(BM1 - .01, OR0 + .01, Y0, Y0 + .3, ZF, ARM_TOP), box(BM1 - .01, OR0 + .01, Y1 - .3, Y1, ZF, ARM_TOP),
                                             slab([(BM0 + .01, YB - .6), (BM0 - (K["bump"] if click else 0), YB), (BM0 + .01, YB + .6)], ZF, ARM_TOP))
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
    return [window, track, pocket, lane]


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


def click(E=2000.0, mu=.35, bump=None):
    """Estimated: the beam, held at both ends (Y0..Y1), pressed at its middle by the bump climbing out of a notch onto the flange (as cartslide.click)."""
    L, t, h = Y1 - Y0, K["beam"], ARM_TOP - ZF
    d = (K["bump"] if bump is None else bump) - g
    k = 192*E*(h*t**3/12)/L**3
    return dict(beam_moves_mm=round(d, 2), strain_pct=round(24*d*(t/2)/L**2*100, 2), push_N=round(k*d*((1 + mu)/(1 - mu) + mu), 1))

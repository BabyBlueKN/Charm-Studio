"""The slide with a snap-in cover, after the trial of plate 15, on the owner's idea: the upper half of the housing is a separate cover that forms the button's
rail. Three parts: bolt, button and cover. The slanted rib and groove stay as on plate 15 (strongslide.py).

1. The button is one solid piece, with no spring. Its flanges reach `ledge` (1.5) under the cover's ledges on both sides.
2. The cover is the housing's upper half: two rails with the ledges, joined by a wall at each end. The button goes into it from below; then the two are
   pressed together into the cutter's pocket. An arm beyond each end wall springs in and clicks a barb under a notch in the pocket's end wall.
   The cover is printed upside down, so that the faces that hold are flat on top as printed.
3. The click that holds the button open or shut is in the cover. A beam along the rim's side, held at both ends, has a bump. It drops into one of two
   notches in the button's flange at the ends of the travel.
4. The bolt is `deep` (0.5) thicker below where it never goes into the wall, so that its groove is 1.3 deep. It still goes in through the window from the
   stamp's side, so the window is as much taller. From the housing side it would need 2 mm more room beyond the rim: the open bolt is still 1.9 in the wall. The cutter keeps the lower half: the bolt's tight track, the floor the cover stands on, and the rib's lane.

Frame as in parts.py. `s`: the button's place along the rim, from Y_OPEN to Y_SHUT. The bolt's middle is at y = 0.
"""
import math

import cadquery as cq
import numpy as np

import bind
from parts import GAP, P, V, WALL, box, slab
from sideslide import prism

K = P["cartridge"]
g = K["gap"]
TIP, Q, N = GAP - K["reach"], K["slope"], K["nose"]/2
STROKE = K["travel"]/Q
Y_OPEN, Y_SHUT = -STROKE/2, STROKE/2
ZF, ZB, LO, TOP, D = K["floor"], K["z0"], K["low"], K["thick"], K["deep"]          # the pocket's floor, the button's underside, the bolt
HOLD = ZB + K["flange"]          # the top of the button's flanges
LEDGE = HOLD + K["ledgeGap"]          # the underside of the cover's ledges
ZT = K["railTop"]
ARM_TOP = LEDGE - K["armGap"]          # the arms and the beam end below the cover's top plate

CX0 = WALL + g          # the cover's side towards the stamp
BR = CX0 + K["bladeRail"]
FL0 = BR + g          # the button's flanges
FL1 = FL0 + K["grip"] + 2*K["ledge"]
GR0, GR1 = FL0 + K["ledge"], FL1 - K["ledge"]          # its grip, between the ledges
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
A0, B0 = Y_OPEN + BACK - K["endGap"], Y_SHUT + FRONT + K["endGap"]          # where the button can go
EL = K["endArm"] + K["armRoom"] + K["bridge"]          # each end of the cover: the arm, room for it to spring in, and an end wall
CY0, CY1 = A0 - EL, B0 + EL
ARM_TIP = OR0 - K["armSlit"]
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
    """Printed on its side. Where it never goes into the wall, it is `deep` thicker below, for a deeper groove. It goes in through the window from the stamp's side."""
    n, b, x0 = N, .5, GAP + .05
    e, f = RC["bevel"], RC["bevelLow"]
    s0 = slab([(TIP + b, -n), (TIP, -n + b), (TIP, n - b), (TIP + b, n), (TAIL - e, n), (TAIL, n - e), (TAIL, f - n), (TAIL - f, -n)], LO - D, TOP)
    z1 = K["high"]
    s0 = s0.intersect(prism([(TIP, LO + b), (TIP + b, LO), (x0 + K["travel"] + .05, LO), (x0 + K["travel"] + .05 + D, LO - D), (TAIL, LO - D), (TAIL, TOP - e), (TAIL - e, TOP), (x0 + TOP - z1, TOP), (x0, z1), (TIP + b, z1), (TIP, z1 - b)], -20, 20))
    w = HALF + K["slotGap"]*math.hypot(1, Q)
    return s0.cut(slab(strip(w, -9, 9, 0), K["grooveFloor"], 9), flared_strip(w, -9, 9, 0, ZB - K["flare"] - .04, .5)).clean().translate(V(drawn_back(s), 0, 0))


def notch_cut(u):
    d = K["bump"] + .05
    return slab([(FL1 + .01, u - .75), (FL1 - d, u), (FL1 + .01, u + .75)], ZB - 1, HOLD + 1)


def button(s=Y_SHUT):
    """Printed standing on its end. Solid, with two notches for the click on the rim's side."""
    e, zb, a, c = .4, K["bottom"], BACK, FRONT
    b = box(FL0, FL1, a, c, ZB, HOLD).fuse(prism([(GR0, ZB), (GR1, ZB), (GR1, zb - e), (GR1 - e, zb), (GR0 + e, zb), (GR0, zb - e)], a, c))
    b = b.intersect(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(a, 0), (a, zb - e), (a + e, zb), (c - e, zb), (c, zb - e), (c, 0)]).close().extrude(30).val())
    for q in np.arange(a + 1.2, c - .8, 1.9):
        b = b.cut(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(q - .45, zb + .01), (q, zb - .45), (q + .45, zb + .01)]).close().extrude(30).val())
    b = b.cut(notch_cut(U_OPEN)).cut(notch_cut(U_SHUT))
    at = (HALF, -9, 9, Y_OPEN)
    rib = slab(strip(*at), K["grooveFloor"] + .1, ZB + .05).fuse(flared_strip(*at, ZB - K["flare"], K["flare"] + .05)).intersect(box(RIB_FROM, RIB_TO, a, c - K["ribRoom"], 0, 20))
    return b.fuse(rib).clean().translate(V(0, s, 0))


def barb(end):
    """On the outer face of the arm at one end (end = 1: +y), bevelled below so that it springs in, flat on top."""
    h, z = K["barb"], ZF
    prof = cq.Workplane("YZ", origin=(K["barbFrom"], 0, 0)).polyline([(0, z), (h, z + .55), (h, z + .8), (0, z + .8)]).close().extrude(ARM_TIP - .1 - K["barbFrom"]).val()
    return prof.translate(V(0, CY1, 0)) if end > 0 else prof.mirror("XZ").translate(V(0, CY0, 0))


def cover(barbs=True):
    """Printed upside down. Rails with ledges, an end wall and a full-height arm at each end, and the beam with its bump. Only the beam is bridged in printing."""
    s = box(CX0, BR, CY0, CY1, ZF, ZT).fuse(box(OR0, CX1, CY0, CY1, ZF, ZT), box(CX0, GR0 - g, CY0, CY1, LEDGE, ZT), box(GR1 + g, CX1, CY0, CY1, LEDGE, ZT),
                                             box(CX0, CX1, A0 - K["bridge"], A0, ZF, ZT), box(CX0, CX1, B0, B0 + K["bridge"], ZF, ZT),
                                             box(BR - .01, ARM_TIP, CY0, CY0 + K["endArm"], ZF, ZT), box(BR - .01, ARM_TIP, CY1 - K["endArm"], CY1, ZF, ZT),
                                             box(BM0, BM1, A0, B0, ZF, ARM_TOP), box(BM1 - .01, OR0 + .01, A0, A0 + .3, ZF, ARM_TOP), box(BM1 - .01, OR0 + .01, B0 - .3, B0, ZF, ARM_TOP),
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
    n = N + .15
    window = box(-3, WALL + .01, -n, n, K["roof"], TOP + .14)
    track = box(WALL - .01, RECESS_END, -n, n, K["roof"], ZF + .01)
    pocket = box(WALL, CX1 + g, CY0 - g, CY1 + g, ZF, 30)
    lane = box(*LANE_X, A0 - .3, B0 + .3, K["grooveFloor"], ZF + .01)
    notches = [box(K["barbFrom"] - .1, ARM_TIP, CY1 + g - .01, CY1 + g + K["barb"] + .15, ZF - .01, ZF + .9), box(K["barbFrom"] - .1, ARM_TIP, CY0 - g - K["barb"] - .15, CY0 - g + .01, ZF - .01, ZF + .9)]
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
    """Pressing the cover in, once: each arm, held at the blade's rail, springs in by the barb and the room, at the barb's middle. And the pull at which a barb
    shears off along its root, both ends together (estimated)."""
    L, t, h, d = ARM_TIP - BR, K["endArm"], ZT - ZF, K["barb"] + g
    at = ((K["barbFrom"] + ARM_TIP)/2 - BR)/L
    tip = d/(at*at*(3 - at)/2)          # tip deflection for d at the barb's middle
    k = 3*E*(h*t**3/12)/L**3
    strain = 3*tip*t/(2*L*L)*100
    push = 2*k*tip*(1 + mu)/(1 - mu)          # two arms, the barb's 45 degree bevel
    shear = 2*flat*.6*(ARM_TIP - .1 - K["barbFrom"])*.8
    return dict(arm_springs_in_mm=round(d, 2), strain_once_pct=round(strain, 2), press_in_N=round(push, 1), barb_under_the_notch_mm=round(K["barb"] - g, 2), barbs_shear_off_N_estimated=round(shear))


def click(E=2000.0, mu=.35):
    """The beam, held at both ends, pressed at its middle by the bump climbing out of a notch onto the flange."""
    L, t, h = B0 - A0, K["beam"], ARM_TOP - ZF
    d = K["bump"] - g
    k = 192*E*(h*t**3/12)/L**3
    return dict(beam_moves_mm=round(d, 2), strain_pct=round(24*d*(t/2)/L**2*100, 2), push_N=round(k*d*((1 + mu)/(1 - mu) + mu), 1))


def stop_holds(strength=40.0):
    """The push on the button, at the end of its travel, at which the cover's end wall starts to bend (estimated): a beam held at both rails, loaded at its
    middle, bent within the printed layers."""
    L, t, h = CX1 - CX0, K["bridge"], ZT - ZF
    return round(strength*(h*t**3/12)/(t/2)*8/L)

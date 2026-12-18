"""The slide with a snap-in cover, second version (plate 18), after the owner tried plate 17: "works best so far".

Changes from cartslide.py, the owner's three, and closer fits against the binding he still found:
1. The window through the cutter's wall is 1 lower: 1.8 high, a close fit (`winGap` 0.12) on the bolt's thin nose. The bolt is therefore thin (1.56)
   wherever it goes into the wall, and thick behind that.
2. The bolt's track and window are 0.2 narrower: `side` 0.05 each side instead of 0.15.
3. The cover has no slots at its ends. Its snap arms hang from its top under a closed skin, down into slots in the pocket's floor, and catch under notches.
4. The bolt cannot pass the low window, so it goes in from above before the cover: dropped into its track 1.95 further out than open, through a slot in
   the housing's back wall, then slid in. A plug on the cover fills that slot and is the bolt's back stop.
5. A lighter click (bump 0.3), the button closer under its ledges (0.06) and its rib 0.05 over the groove's floor, so that it cannot tip.

Frame as in parts.py. `s`: the button's place along the rim, from Y_OPEN to Y_SHUT. The bolt's middle is at y = 0.
"""
import math

import cadquery as cq
import numpy as np

import bind
from parts import GAP, P, V, WALL, box, slab
from sideslide import prism

K = P["cartridge2"]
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
ARM_X = (BR + K["armSide"], OR0 - K["armSide"])          # the arms, free of the rails
ZA = K["armLow"]          # the arms' lower end, in the floor
SN = N + K["side"]          # half the width of the track and window
PN = N + K["plugGap"]          # half the width of the slot in the back wall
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
    """Printed on its side. `loose`: that much narrower each side, with a pit as its mark. Thin where it goes into the wall, 2.06 thick behind that, and `deep` thicker below where it never goes into the wall. It goes in from above."""
    n, b, x0 = N - loose, .5, GAP + .05
    xw = x0 + WALL - GAP + .05          # thin up to here: this part goes into the wall when shut
    e, f = RC["bevel"], RC["bevelLow"]
    s0 = slab([(TIP + b, -n), (TIP, -n + b), (TIP, n - b), (TIP + b, n), (TAIL - e, n), (TAIL, n - e), (TAIL, f - n), (TAIL - f, -n)], LO - D, TOP)
    z1 = K["high"]
    s0 = s0.intersect(prism([(TIP, LO + b), (TIP + b, LO), (x0 + K["travel"] + .05, LO), (x0 + K["travel"] + .05 + D, LO - D), (TAIL, LO - D), (TAIL, TOP - e), (TAIL - e, TOP), (xw + TOP - z1, TOP), (xw, z1), (TIP + b, z1), (TIP, z1 - b)], -20, 20))
    w = HALF + K["slotGap"]*math.hypot(1, Q)
    s0 = s0.cut(slab(strip(w, -9, 9, 0), K["grooveFloor"], 9), flared_strip(w, -9, 9, 0, ZB - K["flare"] - .04, .5))
    if loose:          # a pit on top near the back end tells the looser bolt apart
        s0 = s0.cut(cq.Solid.makeCylinder(.4, 1, V(TAIL - .6, n - 1, TOP - .4)))
    return s0.clean().translate(V(drawn_back(s), 0, 0))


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
    rib = slab(strip(*at), K["grooveFloor"] + K["ribGap"], ZB + .05).fuse(flared_strip(*at, ZB - K["flare"], K["flare"] + .05)).intersect(box(RIB_FROM, RIB_TO, a, c - K["ribRoom"], 0, 20))
    return b.fuse(rib).clean().translate(V(0, s, 0))


def barb(end):
    """At the foot of the arm at one end (end = 1: +y), on its outer face: bevelled below so that it springs in, flat on top."""
    h = K["barb"]
    prof = cq.Workplane("YZ", origin=(ARM_X[0] + .1, 0, 0)).polyline([(0, ZA), (h, ZA + .45), (h, ZA + .75), (0, ZA + .75)]).close().extrude(ARM_X[1] - ARM_X[0] - .2).val()
    return prof.translate(V(0, CY1, 0)) if end > 0 else prof.mirror("XZ").translate(V(0, CY0, 0))


def plug():
    """Fills the slot in the housing's back wall, through which the bolt went in. It is the bolt's back stop."""
    return box(CX1 - .01, EDGE, -PN + g, PN - g, K["roof"] + .05, ZT)


def cover(barbs=True):
    """Printed upside down. Rails with ledges, an end wall at each end and a closed skin over each end, an arm hanging from that skin into the floor, the
    beam with its bump, and the plug. Only the beam is bridged in printing."""
    t = ZT - K["skin"]
    s = box(CX0, BR, CY0, CY1, ZF, ZT).fuse(box(OR0, CX1, CY0, CY1, ZF, ZT), box(CX0, GR0 - g, CY0, CY1, LEDGE, ZT), box(GR1 + g, CX1, CY0, CY1, LEDGE, ZT),
                                             box(CX0, CX1, A0 - K["bridge"], A0, ZF, ZT), box(CX0, CX1, B0, B0 + K["bridge"], ZF, ZT),
                                             box(CX0, CX1, CY0, A0, t, ZT), box(CX0, CX1, B0, CY1, t, ZT),
                                             box(*ARM_X, CY0, CY0 + K["endArm"], ZA, t + .01), box(*ARM_X, CY1 - K["endArm"], CY1, ZA, t + .01),
                                             box(BM0, BM1, A0, B0, ZF, ARM_TOP), box(BM1 - .01, OR0 + .01, A0, A0 + .3, ZF, ARM_TOP), box(BM1 - .01, OR0 + .01, B0 - .3, B0, ZF, ARM_TOP),
                                             slab([(BM0 + .01, YB - .6), (BM0 - K["bump"], YB), (BM0 + .01, YB + .6)], ZF, ARM_TOP), plug())
    if barbs:
        s = s.fuse(barb(1), barb(-1))
    return s.clean()


def house_plan(r=1.6):
    arc = lambda x, y, q, t0, t1: [(x + q*math.cos(t), y + q*math.sin(t)) for t in np.linspace(t0, t1, 9)]
    return [(WALL - .6, START), *arc(EDGE - r, START + r, r, -math.pi/2, 0), *arc(EDGE - r, END - r, r, 0, math.pi/2), (WALL - .6, END)]


def body():
    return slab(house_plan(), 0, ZT)


def cuts():
    window = box(-3, WALL + .01, -SN, SN, LO - K["winGap"], K["high"] + K["winGap"])
    track = box(WALL - .01, RECESS_END, -SN, SN, K["roof"], ZF + .01)
    back = box(RECESS_END - .01, EDGE + 1, -PN, PN, K["roof"], 30)
    pocket = box(WALL, CX1 + g, CY0 - g, CY1 + g, ZF, 30)
    lane = box(*LANE_X, A0 - .3, B0 + .3, K["grooveFloor"], ZF + .01)
    wells, notches = [], []
    for e in (1, -1):
        y0, y1 = (CY0 - g, CY0 + K["endArm"] + K["armRoom"]) if e < 0 else (CY1 - K["endArm"] - K["armRoom"], CY1 + g)
        wells.append(box(ARM_X[0] - .15, ARM_X[1] + .15, y0, y1, ZA - .1, ZF + .01))
        n0, n1 = (CY0 - g - K["barb"] - .1, CY0 - g + .01) if e < 0 else (CY1 + g - .01, CY1 + g + K["barb"] + .1)
        notches.append(box(ARM_X[0], ARM_X[1], n0, n1, ZA - .1, ZA + .85))
    return [window, track, back, pocket, lane, *wells, *notches]


def dropped_in(d=0.0, x=0.0):
    """The bolt on its way in, before the cover: drawn back `x` beyond open, `d` above its track."""
    return bolt(Y_OPEN).translate(V(x, 0, d))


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
    """Pressing the cover in, once: each arm, hanging from the cover's skin, springs in by the barb and the room at its foot. And the pull at which the
    barbs shear off, both ends together (estimated)."""
    L, t, w, d = ZT - K["skin"] - ZA - .4, K["endArm"], ARM_X[1] - ARM_X[0], K["barb"] + g
    k = 3*E*(w*t**3/12)/L**3
    strain = 3*d*t/(2*L*L)*100
    push = 2*k*d*(1 + mu)/(1 - mu)
    shear = 2*flat*.6*(w - .2)*.75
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


# ---- the press-to-unlock button: the owner's other idea after plate 17 ----------------------------------------------------------------------------
# Press the button down, then slide. Its outer side is a spring arm, held only at the front end. A tooth near the arm's free end sits in a notch under
# the cover's outer ledge at each end of the travel, square on both faces, so the button cannot slide. A pad on the arm stands 0.5 above the grip:
# pressing the button's top presses the pad first and the tooth drops out. The rest of the button rests on its rib (0.05 above the groove's floor).
# The arm is 0.45 higher than the other lip, so that it has room to go down over the bolt. Same cutter, bolt and cover outline; the cover has no beam.
B = K["press"]
AX0 = GR1 + B["slit"]          # the arm, from the grip's side
AX1 = OR0 - g          # to the outer rail: it takes the beam's place
PAD = (AX0, AX0 + B["pad"])
OL = PAD[1] + g          # the cover's outer ledge starts here
AZ0, AZ1 = ZB + B["raise"], HOLD + B["raise"]          # the arm's underside and top
LEDGE_B = AZ1 + K["ledgeGap"]
TY = (BACK + B["freeEnd"] + .3, BACK + B["freeEnd"] + .3 + B["toothLong"])          # the tooth, along the button


def press_button(s=Y_SHUT):
    """Printed standing on its back end: the arm then stands on the bed and grows up to its root."""
    e, zb, a, c, r = .4, K["bottom"], BACK, FRONT, B["rootFrom"]
    top = lambda x0, x1, z, y0, y1: prism([(x0, AZ1 - .01), (x1, AZ1 - .01), (x1, z - e), (x1 - e, z), (x0 + e, z), (x0, z - e)], y0, y1)
    b = box(FL0, GR1, a, c, ZB, HOLD).fuse(prism([(GR0, ZB), (GR1, ZB), (GR1, zb - e), (GR1 - e, zb), (GR0 + e, zb), (GR0, zb - e)], a, c),
                                         box(GR1 - .01, AX1, r, c, ZB, AZ1),          # the root, solid
                                         box(AX0, AX1, a + B["freeEnd"], r + .01, AZ0, AZ1),          # the arm
                                         top(*PAD, zb + B["padUp"], a + B["freeEnd"], c),          # the pad, on the arm and the root
                                         box(OL + .05, AX1 - .1, *TY, AZ1 - .01, AZ1 + B["tooth"]))          # the tooth
    for q in np.arange(a + 1.2, c - .8, 1.9):
        b = b.cut(cq.Workplane("YZ", origin=(-9, 0, 0)).polyline([(q - .45, zb + .01), (q, zb - .45), (q + .45, zb + .01)]).close().extrude(30).val())
    at = (HALF, -9, 9, Y_OPEN)
    rib = slab(strip(*at), K["grooveFloor"] + K["ribGap"], ZB + .05).fuse(flared_strip(*at, ZB - K["flare"], K["flare"] + .05)).intersect(box(RIB_FROM, RIB_TO, a, c - K["ribRoom"], 0, 20))
    rib = rib.cut(box(AX0 - .15, 30, -30, r, 0, 20))          # no rib under the free arm
    return b.fuse(rib).clean().translate(V(0, s, 0))


def press_cover(barbs=True):
    """As cover(), without the beam. The outer ledge is higher over the arm and has a notch for the tooth at each end of the travel."""
    t = ZT - K["skin"]
    s = box(CX0, BR, CY0, CY1, ZF, ZT).fuse(box(OR0, CX1, CY0, CY1, ZF, ZT), box(CX0, GR0 - g, CY0, CY1, LEDGE, ZT), box(OL, CX1, CY0, CY1, LEDGE_B, ZT),
                                             box(CX0, CX1, A0 - K["bridge"], A0, ZF, ZT), box(CX0, CX1, B0, B0 + K["bridge"], ZF, ZT),
                                             box(CX0, CX1, CY0, A0, t, ZT), box(CX0, CX1, B0, CY1, t, ZT),
                                             box(*ARM_X, CY0, CY0 + K["endArm"], ZA, t + .01), box(*ARM_X, CY1 - K["endArm"], CY1, ZA, t + .01), plug())
    n = B["notchGap"]
    for s0 in (Y_OPEN, Y_SHUT):
        s = s.cut(box(OL - .01, AX1 + .01, TY[0] + s0 - n, TY[1] + s0 + n, LEDGE_B - .01, AZ1 + B["tooth"] + n))
    if barbs:
        s = s.fuse(barb(1), barb(-1))
    return s.clean()


def pressed(s, d):
    """The press button with its arm bent down d at the tooth: the arm turned about its root (close enough for checking room)."""
    ang = math.degrees(math.atan2(d, B["rootFrom"] - TY[0]))
    arm = box(AX0 - .01, AX1 + .01, BACK - .1, B["rootFrom"], AZ0 - .01, 20)
    b = press_button(0)
    return b.cut(arm).fuse(b.intersect(arm).rotate(V(0, B["rootFrom"], AZ1), V(1, B["rootFrom"], AZ1), ang)).translate(V(0, s, 0))


def unlock(E=2000.0):
    """Pressing the arm down at the tooth until the tooth is out of its notch (estimated)."""
    L, t, w, d = B["rootFrom"] - (TY[0] + TY[1])/2, AZ1 - AZ0, AX1 - AX0, B["tooth"] + .05
    k = 3*E*(w*t**3/12)/L**3
    return dict(tooth_drops_mm=round(d, 2), strain_pct=round(3*d*t/(2*L*L)*100, 2), press_N=round(k*d, 1), room_under_the_arm_over_the_bolt_mm=round(AZ0 - TOP, 2))

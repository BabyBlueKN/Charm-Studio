"""The half-turn knob under a snap-in cover, made compact: plate 23 (plate 21 with thinner end walls and cutter walls, 18 December 2026; revised after
Codex's review LK-02: printed upside down, travel 3.3, more room behind the end walls and over the springs, a ridge grip, a thicker floor under the
cross slot).

`head`: "grip" (a bar to turn with the fingers) or "cross" (the owner's variant: a recessed cross slot for a Phillips or flat screwdriver, its top
0.2 below the cover's top). Both fit the same housing and cover.

Three loose parts: the bolt (plate 19's, through the window from the stamp's side), the knob and the cover.
1. Half a turn of the knob moves the bolt 3.1, by a pin under the knob in a groove across the bolt (as plate 20). At shut and at open the pin is in line
   with the bolt, so a push on the bolt cannot turn the knob.
2. No spring on the knob. The knob has two dimples, upright grooves on opposite sides of its hub. The cover has two springs: straight beams beside the
   hub, held at both ends, each with a ridge in its middle that drops into a dimple at shut and at open. The beams stand free of the cover's top
   (a 0.3 gap) and bend sideways, along the printed layers. Turning out of the click is the same in both directions.
3. The cover holds the knob down: the top of its hub is a 45 degree cone under a matching cone round the cover's hole. The knob goes into the cover from
   below, its grip up through the hole; then both press into the pocket, and the cover's end walls snap in as on plate 19.

Frame as in parts.py. `t`: the knob's turn in degrees, 0 shut (pin towards the stamp), 180 open. Cover printed right side up.
"""
import math

import cadquery as cq

import cart3 as b
from parts import GAP, P, V, WALL, box, slab

K = P["knob3"]
g, g2 = K["gap"], K["endGap"]
R = K["travel"]/2
RP = K["pin"]/2
RK = K["hub"]
RC = RK + g          # the cover's round cavity
RH = K["hole"]
RN = RH - K["neckGap"]
ZF = b.ZF
KB = ZF + K["floorGap"]
ZS = ZF + K["hubTop"]          # the underside of the cover's top
ZT = ZS + (RC - RH) + K["skinTop"]          # the top of the cover and the housing
HT = ZS - K["topGap"]          # the top of the knob's hub
BEAM_TOP = ZS - K["skinGap"]
rail = K["rail"]
XK = WALL + g2 + rail + RC
CX0, CX1 = XK - RC - rail, XK + RC + rail
Y_B0, Y_B1 = RC, RC + K["beam"]          # each beam, on +y
Y_W0 = Y_B1 + K["beamSlot"]
CY1 = Y_W0 + K["wall"]
CY0 = -CY1
TIP_X = CX1 - rail - K["tipSlit"]          # the end walls' free ends
XG = XK - R
TAIL = XG + RP + K["pinGap"] + K["web"]
RECESS_END = TAIL + K["travel"] + K["behind"]
EDGE = max(CX1 + g2 + K["sideWall"], RECESS_END + K["backWall"])
START, END = CY0 - g2 - K["sideWall"], CY1 + g2 + K["sideWall"]


def drawn_back(t):
    return R*(1 - math.cos(math.radians(t)))


def turned(s, t):
    return s.rotate(V(XK, 0, 0), V(XK, 0, 1), -t)


def revolved(pts):
    return cq.Workplane("XZ", origin=(XK, 0, 0)).polyline(pts).close().revolve(360, (0, 0, 0), (0, 1, 0)).val()


def bolt(t=0.0, loose=0.0):
    """Plate 19's bolt with a straight groove across it for the pin. Printed on its side."""
    n, c, x0 = b.N - loose, .5, GAP + .05
    e, f = b.RC["bevel"], b.RC["bevelLow"]
    TIP, LO, TOP = b.TIP, b.LO, b.TOP
    s0 = slab([(TIP + c, -n), (TIP, -n + c), (TIP, n - c), (TIP + c, n), (TAIL - e, n), (TAIL, n - e), (TAIL, f - n), (TAIL - f, -n)], LO, TOP)
    z1 = b.K["high"]
    s0 = s0.intersect(b.prism([(TIP, LO + c), (TIP + c, LO), (TAIL, LO), (TAIL, TOP - e), (TAIL - e, TOP), (x0 + TOP - z1, TOP), (x0, z1), (TIP + c, z1), (TIP, z1 - c)], -20, 20))
    w = RP + K["pinGap"]
    s0 = s0.cut(box(XG - w, XG + w, -9, 9, K["grooveFloor"], 9))
    if loose:
        s0 = s0.cut(cq.Solid.makeCylinder(.4, 1, V(TAIL - .6, n - 1, TOP - .4)))
    return s0.clean().translate(V(drawn_back(t), 0, 0))


def vee(y_face, depth, out, z0, z1):
    """An upright 45 degree ridge (out > 0) or groove on a face at y = y_face, pointing towards -y, centred at x = XK."""
    w = depth + out
    return slab([(XK - w, y_face + out), (XK + w, y_face + out), (XK + .05, y_face - depth), (XK - .05, y_face - depth)], z0, z1)


def knob(t=0.0, head="grip"):
    """Printed upside down, on the top of its grip or its flat top, so that nothing overhangs more than 45 degrees and the pin is printed last. Hub with a
    45 degree top, a round neck through the cover's hole, the grip on top along the pin's line, a pin below, and two dimples. The grip is a ridge with
    45 degree sides inside the neck's circle, so it goes through the hole and prints upside down."""
    top = ZT + .1 if head == "grip" else ZT - K["sunk"]
    s = revolved([(0, KB), (RK - .3, KB), (RK, KB + .3), (RK, HT), (RN, HT + RK - RN), (RN, top), (0, top)])
    if head == "grip":
        gw, gh, z0 = K["gripWide"]/2, K["grip"], ZT + .09
        ridge = cq.Workplane("YZ", origin=(XK - RN - 1, 0, 0)).polyline([(-gw - gh, z0), (gw + gh, z0), (gw, z0 + gh), (-gw, z0 + gh)]).close().extrude(2*RN + 2).val()
        grip = ridge.intersect(cq.Solid.makeCylinder(RN, gh + .2, V(XK, 0, z0 - .05)))
        grip = grip.cut(cq.Solid.makeCylinder(.3, .5, V(XK - 1.5, 0, z0 + gh - .4)))          # a pit at the pin's end: points at the stamp when shut
        s = s.fuse(grip)
    else:
        s = s.cut(cross(top))
    s = s.fuse(cq.Solid.makeCylinder(RP, KB - K["grooveFloor"] - .1 + .01, V(XK - R, 0, K["grooveFloor"] + .1)))
    d = K["bump"] + K["dimpleClear"] - (RC - RK)          # deep enough that the ridge rests in it untouched
    dim = vee(RK, d, .1, KB - .1, HT + .1)
    s = s.cut(dim).cut(dim.mirror("XZ", (XK, 0, 0)))
    return turned(s.clean(), t)


def cross(top):
    """A cross slot for a Phillips or flat screwdriver: two slots, wider at the top, with a cone in the middle for the Phillips tip; and a small notch on the
    neck's edge at the pin's end that points at the stamp when shut."""
    w, L, d, e = K["crossWide"]/2, K["crossLong"]/2, K["crossDeep"], K["crossTaper"]
    arm = lambda: b.prism([(-w - e, top + .01), (w + e, top + .01), (w, top - d), (-w, top - d)], -L, L)
    a1 = arm().translate(V(XK, 0, 0))
    a2 = a1.rotate(V(XK, 0, 0), V(XK, 0, 1), 90)
    cone = cq.Solid.makeCone(.2, 1.5, 1.3, V(XK, 0, top - 1.3 + .01))          # a blunt tip: a sharp point leaves a bad mesh
    mark = slab([(XK - RN - .1, -.4), (XK - RN + .3, 0), (XK - RN - .1, .4)], top - .5, top + .1)          # clear of the slot's end
    return a1.fuse(a2, cone, mark)


def ridges():
    r = vee(Y_B0, K["bump"], .01, ZF, BEAM_TOP)
    return r.fuse(r.mirror("XZ", (XK, 0, 0)))


def barb(end):
    h, z = K["barb"], ZF
    prof = cq.Workplane("YZ", origin=(TIP_X - .1 - K["barbLong"], 0, 0)).polyline([(0, z), (h, z + .4), (h, z + .7), (0, z + .7)]).close().extrude(K["barbLong"]).val()
    return prof.translate(V(0, CY1, 0)) if end > 0 else prof.mirror("XZ").translate(V(0, CY0, 0))


def cover(barbs=True, bumps=True):
    """Printed right side up: rails, beams and end walls stand on the plate; the top bridges over them, 0.3 above the beams and end walls."""
    s = box(CX0, CX0 + rail, CY0, CY1, ZF, ZT).fuse(box(CX1 - rail, CX1, CY0, CY1, ZF, ZT), box(CX0, CX1, CY0, CY1, ZS, ZT))
    for m in (1, -1):
        y = lambda a, c: (min(m*a, m*c), max(m*a, m*c))
        s = s.fuse(box(CX0 + rail - .01, CX1 - rail + .01, *y(Y_B0, Y_B1), ZF, BEAM_TOP),
                   box(CX0 + rail - .01, TIP_X, *y(Y_W0, CY1), ZF, BEAM_TOP))
    s = s.cut(revolved([(0, ZF - 1), (RC, ZF - 1), (RC, ZS), (RH, ZS + RC - RH), (RH, ZT + 1), (0, ZT + 1)]))
    if bumps:
        s = s.fuse(ridges())
    if barbs:
        s = s.fuse(barb(1), barb(-1))
    return s.clean()


def house_plan(r=1.6):
    arc = lambda x, y, q, t0, t1: [(x + q*math.cos(u), y + q*math.sin(u)) for u in [t0 + (t1 - t0)*i/8 for i in range(9)]]
    return [(WALL - .6, START), *arc(EDGE - r, START + r, r, -math.pi/2, 0), *arc(EDGE - r, END - r, r, 0, math.pi/2), (WALL - .6, END)]


def body():
    return slab(house_plan(), 0, ZT)


def cuts():
    n = b.N + b.K["side"]
    window = box(-3, WALL + .01, -n, n, b.K["roof"], b.TOP + .14)
    track = box(WALL - .01, RECESS_END, -n, n, b.K["roof"], ZF + .01)
    pin_room = cq.Solid.makeCylinder(R + RP + .15, ZF + .01 - (K["grooveFloor"] - .05), V(XK, 0, K["grooveFloor"] - .05))
    pocket = box(CX0 - g2, CX1 + g2, CY0 - g2, CY1 + g2, ZF, 30)
    x0, x1 = TIP_X - .2 - K["barbLong"], TIP_X
    notches = [box(x0, x1, CY1 + g2 - .01, CY1 + g2 + K["barb"] + .12, ZF - .01, ZF + .8), box(x0, x1, CY0 - g2 - K["barb"] - .12, CY0 - g2 + .01, ZF - .01, ZF + .8)]
    return [window, track, pin_room, pocket, *notches]


def edge(height=17.0):
    import sideslide as old
    site = dict(p=(0, 0), angle=0, house=house_plan())
    rim = old.rim_plan([(-40, -60), (WALL + 5, -60), (WALL + 5, 60), (-40, 60)], [site])
    s = box(GAP, WALL, -18, 26, 0, height).fuse(box(GAP, WALL + 5, -18, 26, 0, 2.5), slab(rim, 0, 2.5).intersect(box(GAP, 30, -18, 26, 0, 9)), body())
    for c in cuts():
        s = s.cut(c)
    return s.clean()


def torque_per_N(t):
    return round(R*math.sin(math.radians(t)), 3)


def click(E=2000.0, mu=.35):
    """Each beam, held at both ends, pushed out at its middle by the hub where its ridge has climbed out of a dimple (estimated); two beams, 45 degree ramps."""
    L, t, h, d = 2*RC, K["beam"], BEAM_TOP - ZF, K["bump"] - (RC - RK)
    k = 192*E*(h*t**3/12)/L**3
    f = k*d
    return dict(beam_moves_mm=round(d, 2), strain_pct=round(12*d*t/L**2*100, 2), each_beam_N=round(f, 1),
                turn_out_of_a_click_N_mm=round(2*f*RK*(1 + mu)/(1 - mu)), push_at_the_grip_end_N=round(2*f*RK*(1 + mu)/(1 - mu)/(K["gripLong"]/2), 1))


def snap_in(E=2000.0, flat=35.0, mu=.35):
    """Pressing the cover in, once: each end wall, held at the blade's rail, springs in by the barb; and the pull at which the barbs shear (estimated)."""
    L, t, h, d = TIP_X - (CX0 + rail), K["wall"], BEAM_TOP - ZF, K["barb"] + g2
    at = (TIP_X - .1 - K["barbLong"]/2 - (CX0 + rail))/L
    tip = d/(at*at*(3 - at)/2)
    k = 3*E*(h*t**3/12)/L**3
    return dict(end_wall_springs_in_mm=round(d, 2), its_free_end_mm=round(tip, 2), room_behind_it_mm=K["beamSlot"], strain_once_pct=round(3*tip*t/(2*L*L)*100, 2),
                press_in_N=round(2*k*tip*(1 + mu)/(1 - mu), 1), barbs_shear_off_N_estimated=round(2*flat*.6*K["barbLong"]*.7))


def pin_holds(strength=40.0, across=.5):
    arm = (KB - K["grooveFloor"] - .1)/2
    return round(strength*across*math.pi*K["pin"]**3/32/arm)

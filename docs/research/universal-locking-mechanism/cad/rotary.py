"""A half-turn knob, a different lock beside the slides: Claude's design of 18 December 2026, alongside Codex's reversed slide (LK-01).

Two loose parts, the bolt and the knob; no cover and no spring arms. The bolt is plate 19's (cart3.py): it goes in through the window from the stamp's side.
1. The knob turns about an upright axis over the bolt. A pin under it sits in a groove across the bolt, so half a turn moves the bolt by twice the pin's
   distance from the axis, 3.1. At shut and at open the pin is straight in line with the bolt (dead centre): a push on the bolt cannot turn the knob.
2. The knob holds itself in by a bayonet: two lugs at its foot turn under a lip in the cutter's housing. The lugs and the notches in the lip are of
   different widths, so they line up only at one place, a quarter turn beyond open (`release`); there the knob lifts out, and that is how it goes in.
3. A click at shut and at open: a bump on a short arc spring in the knob's hub drops into a dimple in the bore. The arc bends sideways, along the printed
   layers.

Frame as in parts.py. `t`: the knob's turn in degrees, 0 shut, 180 open; the pin is towards the stamp at 0.
"""
import math

import cadquery as cq

import cart3 as b
from parts import GAP, P, V, WALL, box, slab

K = P["rotary"]
g = K["gap"]
R = K["travel"]/2          # the pin's distance from the axis
RP = K["pin"]/2
RK, RG = K["hub"], K["groove"]          # the knob's hub, the groove under the lip
XK = WALL + RG + K["wallClear"]          # the knob's axis
ZF, ZT = b.ZF, K["top"]
KB = ZF + .05          # the knob's foot
LUG1 = K["lugTop"]
XG = XK - R          # the bolt's groove, shut
TAIL = XG + RP + K["pinGap"] + K["web"]
RECESS_END = TAIL + K["travel"] + K["behind"]
EDGE = max(XK + RG + K["sideWall"], RECESS_END + K["backWall"])
START, END = -(RG + K["sideWall"]), RG + K["sideWall"]
RELEASE = 270


def drawn_back(t):
    return R*(1 - math.cos(math.radians(t)))


def turned(s, t):
    return s.rotate(V(XK, 0, 0), V(XK, 0, 1), -t)


def ring(r0, r1, z0, z1, a0=0.0, a1=360.0):
    """A ring sector about the knob's axis, angles in degrees, anticlockwise from +x."""
    full = cq.Solid.makeCylinder(r1, z1 - z0, V(XK, 0, z0)).cut(cq.Solid.makeCylinder(r0, z1 - z0, V(XK, 0, z0))) if r0 > 0 else cq.Solid.makeCylinder(r1, z1 - z0, V(XK, 0, z0))
    if a1 - a0 >= 360:
        return full
    n = 24
    pts = [(XK, 0)] + [(XK + 2*RG*math.cos(math.radians(a0 + (a1 - a0)*i/n)), 2*RG*math.sin(math.radians(a0 + (a1 - a0)*i/n))) for i in range(n + 1)]
    return full.intersect(slab(pts, z0 - 1, z1 + 1))


def revolved(pts, a0=0.0, a1=360.0):
    """A shape of revolution about the knob's axis from an (r, z) outline."""
    s = cq.Workplane("XZ", origin=(XK, 0, 0)).polyline(pts).close().revolve(360, (0, 0, 0), (0, 1, 0)).val()
    return s if a1 - a0 >= 360 else s.intersect(ring(0, 2*RG, -5, 20, a0, a1))


def bolt(t=0.0, loose=0.0):
    """Plate 19's bolt with its rib groove replaced by a straight groove across it for the pin. Printed on its side."""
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


def knob(t=0.0, bump=True):
    """Printed upright on its foot. Hub, two lugs with sloped tops, the pin below, the grip on top along the pin's line, and the arc spring with its bump."""
    hub = cq.Solid.makeCylinder(RK, ZT - KB, V(XK, 0, KB))
    top = lambda r: LUG1 + RG - r - .14          # 0.1 under the lip's 45 degree underside
    lug = lambda a, w: revolved([(RK - .3, KB), (RG - .15, KB), (RG - .15, top(RG - .15)), (RK - .3, top(RK - .3))], a - w/2, a + w/2)
    s = hub.fuse(lug(90, K["lugA"]), lug(270, K["lugB"]))
    s = s.fuse(cq.Solid.makeCylinder(RP, KB - K["grooveFloor"] - .1 + .01, V(XK - R, 0, K["grooveFloor"] + .1)))
    gl, gw = K["gripLong"]/2, K["gripWide"]/2
    grip = box(XK - gl, XK + gl, -gw, gw, ZT - .01, ZT + K["grip"])
    grip = grip.cut(cq.Solid.makeCylinder(.35, .5, V(XK - gl + 1.0, 0, ZT + K["grip"] - .4)))          # a pit at the pin's end: points at the stamp when shut
    s = s.fuse(grip)
    a0, a1, t0 = K["springFrom"], K["springTo"], RK - K["spring"]
    zs = ZT - .9
    s = s.cut(ring(t0 - K["springSlit"], t0, zs, ZT + .01, a0, a1 + 4)).cut(ring(t0 - .01, RK + .01, zs, ZT + .01, a1, a1 + 4))
    if bump:
        a = math.radians(K["bumpAt"])
        s = s.fuse(cq.Solid.makeCylinder(.3, .5, V(XK + (RK + g + K["bump"] - .3)*math.cos(a), (RK + g + K["bump"] - .3)*math.sin(a), zs + .2)))
    return turned(s.clean(), t)


def house_plan(r=1.6):
    arc = lambda x, y, q, t0, t1: [(x + q*math.cos(u), y + q*math.sin(u)) for u in [t0 + (t1 - t0)*i/8 for i in range(9)]]
    return [(WALL - .6, START), *arc(EDGE - r, START + r, r, -math.pi/2, 0), *arc(EDGE - r, END - r, r, 0, math.pi/2), (WALL - .6, END)]


def body():
    return slab(house_plan(), 0, ZT)


def cuts():
    n = b.N + b.K["side"]
    window = box(-3, WALL + .01, -n, n, b.K["roof"], b.TOP + .14)
    track = box(WALL - .01, RECESS_END, -n, n, b.K["roof"], ZF + .01)
    w = R + RP + .15
    pin_room = box(XK - w, XK + w, -w, w, K["grooveFloor"] - .05, ZF + .01)
    bore = cq.Solid.makeCylinder(RK + g, 30, V(XK, 0, ZF))
    mouth = revolved([(RK + g, ZT - .3), (RK + g + .3, ZT + .01), (0, ZT + .01), (0, ZT - .3)])
    groove = revolved([(0, ZF - .01), (RG, ZF - .01), (RG, LUG1), (RK + g, LUG1 + RG - RK - g), (0, LUG1 + RG - RK - g)])
    notches = [ring(0, RG, ZF - .01, 30, a - w2/2, a + w2/2) for a, w2 in ((90 - RELEASE, K["notchA"]), (270 - RELEASE, K["notchB"]))]
    dimples = []
    for t in (0, 180):
        a = math.radians(K["bumpAt"] - t)
        dimples.append(cq.Solid.makeCylinder(.35, .9, V(XK + (RK + g + .05)*math.cos(a), (RK + g + .05)*math.sin(a), ZT - .9)))
    return [window, track, pin_room, bore, mouth, groove, *notches, *dimples]


def edge(height=17.0):
    import sideslide as old
    site = dict(p=(0, 0), angle=0, house=house_plan())
    rim = old.rim_plan([(-40, -60), (WALL + 5, -60), (WALL + 5, 60), (-40, 60)], [site])
    s = box(GAP, WALL, -18, 26, 0, height).fuse(box(GAP, WALL + 5, -18, 26, 0, 2.5), slab(rim, 0, 2.5).intersect(box(GAP, 30, -18, 26, 0, 9)), body())
    for c in cuts():
        s = s.cut(c)
    return s.clean()


def torque_per_N(t):
    """N mm of turn on the knob per newton pushing the bolt back: zero at shut and open, so the stamp cannot open the lock."""
    return round(R*math.sin(math.radians(t)), 3)


def click(E=2000.0, mu=.35):
    """The arc spring, held at its one end, pushed in by the bump's height where it climbs out of its dimple (estimated)."""
    L = math.radians(K["springTo"] - K["springFrom"])*(RK - K["spring"]/2)
    t, h, d = K["spring"], .9, K["bump"]
    k = 3*E*(h*t**3/12)/L**3
    f = k*d
    return dict(bump_moves_mm=d, strain_pct=round(3*d*t/(2*L*L)*100, 2), spring_N=round(f, 1), turn_to_click_out_N_mm=round(f*(RK + g)*(1 + mu)/(1 - mu), 1))


def pin_holds(strength=40.0, across=.5):
    """The push on the bolt at which the pin starts to bend (estimated): a short post, loaded at its middle, printed upright, so bent across the layers;
    `across` is the share of the strength left across the layers."""
    arm = (KB - K["grooveFloor"] - .1)/2
    return round(strength*across*math.pi*K["pin"]**3/32/arm)


def lugs_hold(shear=20.0):
    """The pull on the knob at which the lugs shear off at the hub, across the layers (estimated)."""
    a = math.radians(K["lugA"] + K["lugB"])*RK*(LUG1 - KB)
    return round(shear*a)

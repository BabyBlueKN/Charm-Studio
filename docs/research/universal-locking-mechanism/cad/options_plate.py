"""Test plate 10: one ring with four different locks, for the discs of plates 5 to 8. Writes coupons/coupon10-*, data/coupon10.json and figures/coupon10.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/options_plate.py
"""
import json
import math

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np

import options as o
from figures import CUT, FIG, MOVE, STAMP, show
from module_coupon import save as save_
from parts import GAP, HERE, HOME, V, WALL, box, put, vol
from thumb import B as TB, notch

R, TOP, LIP = 22.5, 8.0, WALL + 7.0
GOLD, BLUE, T = "#d9b04e", "#6f8fc9", o.TRAVEL
NAMES = ("A  Stopper", "B  Switch", "C  Dial", "D  Lever")


def ring():
    cyl = lambda r, a, b: cq.Solid.makeCylinder(r, b - a, V(0, 0, a))
    cone = lambda r0, r1, a, b: cq.Solid.makeCone(r0, r1, b - a, V(0, 0, a))
    s = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + 2 - 1.5*(TOP - 4)/13, 4, TOP), cyl(R + LIP, 0, 2.5), cone(R + LIP, R + WALL, 2.5, 4))
    wall = [((R + WALL)*math.cos(a) - R - .8, (R + WALL)*math.sin(a)) for a in np.linspace(-.35, .35, 41)]
    mods = [o.Stopped(), o.Socket(), o.Socket(), o.Socket()]
    sites = [dict(p=(R*math.cos(i*math.pi/2), R*math.sin(i*math.pi/2)), angle=90*i) for i in range(4)]
    for m, q in zip(mods, sites):
        s = s.fuse(put(m.body(wall), q))
    s = s.cut(cyl(R + GAP, -1, TOP + 1))
    for m, q in zip(mods, sites):
        for c in m.cuts():
            s = s.cut(put(c, q))
    disc = cyl(R, 0, 4)
    for q in sites:
        disc = disc.cut(put(notch(), q))
    for i in range(4):          # one to four dimples beside each place
        for j in range(i + 1):
            a = math.radians(90*i + 33 + 3.5*j)
            s = s.cut(cq.Solid.makeCylinder(.7, .6, V((R + WALL + 3.5)*math.cos(a), (R + WALL + 3.5)*math.sin(a), -.1)))
    return s.clean(), disc.clean(), sites


def inside(i, shut):
    """The parts of one lock in place: [(shape, colour)]."""
    if i == 0:
        s = o.Stopped()
        return [(s.bolt(0 if shut else TB["travel"], height=2.0, grooves=2), MOVE), (s.stopper(-.03), GOLD)]
    if i == 1:
        return [(o.switch(0 if shut else T), MOVE), (o.horseshoe(), BLUE), (o.lid("switch"), GOLD)]
    a = 0 if shut else 180
    return [(o.dial(a, i == 3), MOVE), (o.bar(o.slide_at(a)), BLUE), (o.lid("dial"), GOLD)]


def down(s, axis=None, deg=0):
    """Turned onto its print face, centred, on the bed."""
    if axis:
        s = s.rotate(V(0, 0, 0), axis, deg)
    b = s.BoundingBox()
    return s.translate(V(-(b.xmin + b.xmax)/2, -(b.ymin + b.ymax)/2, -b.zmin))


def standing_switch(grooves=3):
    """On the button's outer end, nose up. A loose block under the body, 0.2 below it, is broken away after printing."""
    s = o.switch(0, grooves=grooves)
    end = s.BoundingBox().xmax
    foot = box(o.O["rear"] + .2, end, -o.O["bodyHalf"], o.O["bodyHalf"], o.O["bodyLow"] + .05, o.Z1 + .6)
    return down(cq.Compound.makeCompound([s, foot]), V(0, 1, 0), 90)


if __name__ == "__main__":
    s, disc, sites = ring()
    home = disc.translate(V(0, 0, HOME))
    over, up = (V(1, 0, 0), 180), (V(0, 1, 0), 90)
    st = o.Stopped()
    save = lambda x, n: save_(x, f"coupon10-{n}")
    shut = [[(put(p, q), c) for p, c in inside(i, True)] for i, q in enumerate(sites)]
    away = [[(put(p, q), c) for p, c in inside(i, False)] for i, q in enumerate(sites)]
    path = cq.Solid.makeCylinder(R + GAP, 40, V(0, 0, -12))
    res = dict(note="Calculated from the CAD. Nothing printed.", ring=save(s, "ring"),
               in_ring_mm3={n: round(sum(vol(p, s) for p, _ in a + b), 3) for n, a, b in zip(NAMES, shut, away)},
               in_disc_mm3={n: round(sum(vol(p, home) for p, _ in a), 3) for n, a in zip(NAMES, shut)},
               in_the_opening_when_open_mm3={n: round(sum(vol(p, path) for p, _ in a), 3) for n, a in zip(NAMES, away)})
    res["parts"] = {
        "a-bolt-normal": save(down(st.bolt(0, height=2.0, grooves=2), *up), "a-bolt-normal"), "a-bolt-firm": save(down(st.bolt(0, height=2.0, grooves=3, click=.1), *up), "a-bolt-firm"),
        **{f"a-stopper-{k}": save(down(st.stopper(t), *over), f"a-stopper-{k}") for k, t in (("loose", -.08), ("middle", -.03), ("tight", .03))},
        "b-slider": save(standing_switch(), "b-slider"),
        **{f"b-spring-{k}": save(down(o.horseshoe(e, marks=i + 1), *over), f"b-spring-{k}") for i, (k, e) in enumerate((("soft", -.2), ("middle", 0), ("firm", .2)))},
        **{f"{n}-cover-{k}": save(down(o.lid(kind, e)), f"{n}-cover-{k}") for n, kind in (("b", "switch"), ("cd", "dial")) for k, e in (("normal", 0), ("loose", .08))},
        "cd-bolt": save(down(o.bar(), *over), "cd-bolt"),
        "c-dial": save(down(o.dial(0)), "c-dial"), "d-lever": save(down(o.dial(0, True)), "d-lever")}
    print(json.dumps(res, indent=1))
    (HERE/"data/coupon10.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    fig, at = plt.figure(figsize=(17, 6)), (0, 0, 0)
    hand, blade = ((.5, -.9, -1.5), (0, 0, -1)), ((.5, -.9, 1.5), (0, 0, 1))
    show(fig.add_subplot(131), [(s, CUT, at), *((p, c, at) for a in away for p, c in a)], hand, "All open: the opening is clear", zoom=1.2)
    show(fig.add_subplot(132), [(s, CUT, at), *((p, c, at) for a in shut for p, c in a), (home, STAMP, at)], hand, "All shut, with a stamp you already have", zoom=1.2)
    show(fig.add_subplot(133), [(s, CUT, at), *((p, c, at) for a in shut for p, c in a)], blade, "From the blade side", zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .94, .01)
    fig.savefig(FIG/"coupon10.png", dpi=110)

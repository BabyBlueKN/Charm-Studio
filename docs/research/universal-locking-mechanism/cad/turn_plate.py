"""Test plate 12: a 40 mm round cutter, 8 high, with three turn buttons, its stamp blank, and buttons with dots of three heights.
Writes coupons/coupon12-*, data/coupon12.json, figures/coupon12.png and figures/turn.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/turn_plate.py
"""
import json
import math

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np

import turnbutton as t
from figures import CUT, FIG, MOVE, STAMP as TAN, show
from module_coupon import save as save_
from parts import GAP, HERE, HOME, V, WALL, put, vol
from turn_check import edge

T, R, TOP, LIP = t.T, 20.0, 8.0, WALL + 5.0
DOTS = dict(low=.15, middle=.25, high=.35)


def ring():
    cyl = lambda q, a, b: cq.Solid.makeCylinder(q, b - a, V(0, 0, a))
    cone = lambda r0, r1, a, b: cq.Solid.makeCone(r0, r1, b - a, V(0, 0, a))
    s = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + 2 - 1.5*(TOP - 4)/13, 4, TOP), cyl(R + LIP, 0, 2.5), cone(R + LIP, R + WALL, 2.5, 4))
    sites = [dict(p=(R*math.cos(a), R*math.sin(a)), angle=math.degrees(a)) for a in (0, 2*math.pi/3, 4*math.pi/3)]
    g = [((R + WALL - .5)*math.cos(a) - R, (R + WALL - .5)*math.sin(a)) for a in np.linspace(-.3, .36, 30)]
    e = T["edge"]
    out = lambda y: math.sqrt((R + LIP - .1)**2 - y*y) - R
    ear = t.slab(g + [(out(10.5), 10.5), (e - .1, 7.6), (e + .3, 5.0), (e, 2), (e, -4.0), (out(8.6), -8.6)], 0, 2.5)
    for q in sites:
        s = s.fuse(put(ear, q))
    s = s.cut(cyl(R + GAP, -1, TOP + 1))
    disc = cyl(R, 0, 4)
    for q in sites:
        for c in t.cuts() + t.dimples():
            s = s.cut(put(c, q))
        disc = disc.cut(put(t.notch(), q))
    return s.clean(), disc.clean(), sites


def lying(s):
    """On its flat side."""
    s = s.rotate(V(0, 0, 0), V(1, 0, 0), 90)
    b = s.BoundingBox()
    return s.translate(V(-(b.xmin + b.xmax)/2, -(b.ymin + b.ymax)/2, -b.zmin))


if __name__ == "__main__":
    s, disc, sites = ring()
    home, path = disc.translate(V(0, 0, HOME)), cq.Solid.makeCylinder(R + GAP, 40, V(0, 0, -12))
    at_, save = lambda a: [put(t.button(a), q) for q in sites], lambda x, n: save_(x, f"coupon12-{n}")
    shut, away = at_(0), at_(90)
    turning = [put(t.button(a, dot=0), sites[0]) for a in range(-45, 91, 15)]
    res = dict(note="Calculated from the CAD. Nothing printed.", ring=save(s, "ring"), disc=save(disc, "disc"),
               in_ring_mm3=dict(shut=[round(vol(p, s), 3) for p in shut], open=[round(vol(p, s), 3) for p in away], turning_without_dot=[round(vol(p, s), 3) for p in turning]),
               in_disc_mm3=[round(vol(p, home), 3) for p in shut + turning[3:]], in_the_opening_when_open_mm3=[round(vol(p, path), 3) for p in away],
               buttons={n: save(lying(t.button(0, d)), f"button-{n}") for n, d in DOTS.items()})
    print(json.dumps(res, indent=1))
    (HERE/"data/coupon12.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    at, hand, blade = (0, 0, 0), ((.5, -.9, -1.5), (0, 0, -1)), ((.5, -.9, 1.5), (0, 0, 1))
    fig = plt.figure(figsize=(17, 6))
    show(fig.add_subplot(131), [(s, CUT, at), *((p, MOVE, at) for p in away)], hand, "Open, from the hand's side", zoom=1.25)
    show(fig.add_subplot(132), [(s, CUT, at), *((p, MOVE, at) for p in shut), (home, TAN, at)], hand, "Shut, with its stamp", zoom=1.25)
    show(fig.add_subplot(133), [(s, CUT, at), *((p, MOVE, at) for p in shut)], blade, "Shut, from the blade's side", zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .94, .01)
    fig.savefig(FIG/"coupon12.png", dpi=110)

    c = edge(12)
    fig = plt.figure(figsize=(17, 9.5))
    d = 8*math.cos(math.radians(T["slotDeg"]))
    up, below = ((1.1, .5, -1.5), (0, 0, -1)), ((1.3, .5, 1.1), (0, 0, 1))
    views = [("The only moving part", [(t.button(180), MOVE, at)], ((.35, -1, -.45), (0, 0, -1))),
             ("1. Slide it in at an angle", [(c, CUT, at), (t.button(-45), MOVE, (d, 8*math.sin(math.radians(T["slotDeg"])), 0))], up),
             ("2. Turn it: open", [(c, CUT, at), (t.button(90), MOVE, at)], up),
             ("3. Turn it a quarter: shut", [(c, CUT, at), (t.button(0), MOVE, at)], up),
             ("Open, from the blade's side", [(c, CUT, at), (t.button(90), MOVE, at)], below), ("Shut, from the blade's side", [(c, CUT, at), (t.button(0), MOVE, at)], below)]
    for i, (name, items, view) in enumerate(views):
        show(fig.add_subplot(2, 3, i + 1), items, view, name, zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"turn.png", dpi=95)

"""Test plate 13: a 45 mm round cutter, 8 high, with three sideways slides, bolts, and buttons with leaves of three strengths. It fits the stamp discs of
plates 5 to 8. Writes coupons/coupon13-*, data/coupon13.json, figures/coupon13.png and figures/side.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/side_plate.py
"""
import json
import math

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np

import sideslide as k
from figures import CUT, FIG, MOVE, STAMP as TAN, show
from module_coupon import save as save_
from parts import GAP, HERE, HOME, V, WALL, box, put, slab, vol
from side_check import edge
from thumb import notch

R, TOP, LIP = 22.5, 8.0, WALL + 5.0
LEAVES = dict(soft=.65, normal=.75, firm=.85)
GOLD = "#e0a83a"


def ring():
    cyl = lambda q, a, b: cq.Solid.makeCylinder(q, b - a, V(0, 0, a))
    cone = lambda r0, r1, a, b: cq.Solid.makeCone(r0, r1, b - a, V(0, 0, a))
    s = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + 2 - 1.5*(TOP - 4)/13, 4, TOP), cyl(R + LIP, 0, 2.5), cone(R + LIP, R + WALL, 2.5, 4))
    sites = [dict(p=(R*math.cos(a), R*math.sin(a)), angle=math.degrees(a)) for a in (0, 2*math.pi/3, 4*math.pi/3)]
    plain = [((R + LIP)*math.cos(a), (R + LIP)*math.sin(a)) for a in np.linspace(0, 2*math.pi, 361)[:-1]]
    s = s.fuse(slab(k.rim_plan(plain, sites), 0, 2.5), *[put(k.body(), q) for q in sites])
    s = s.cut(cyl(R + GAP, -1, TOP + 1))
    disc = cyl(R, 0, 4)
    for q in sites:
        for c in k.cuts():
            s = s.cut(put(c, q))
        disc = disc.cut(put(notch(), q))
    return s.clean(), disc.clean(), sites


def flat(s, over=False):
    if over:
        s = s.rotate(V(0, 0, 0), V(1, 0, 0), 180)
    b = s.BoundingBox()
    return s.translate(V(-(b.xmin + b.xmax)/2, -(b.ymin + b.ymax)/2, -b.zmin))


if __name__ == "__main__":
    s, disc, sites = ring()
    home, path = disc.translate(V(0, 0, HOME)), cq.Solid.makeCylinder(R + GAP, 40, V(0, 0, -12))
    pair = lambda p: [x for q in sites for x in (put(k.bolt(p), q), put(k.button(p), q))]
    shut, away, r3 = pair(k.Y_SHUT), pair(k.Y_OPEN), lambda v: round(v, 3)
    way = [put(k.button(k.Y_SHUT, squeezed=True).translate(V(0, d, 0)), sites[0]) for d in (0, 1, 3, 5, 7, 9)]
    res = dict(note="Calculated from the CAD. Nothing printed.", ring=save_(s, "coupon13-ring"), in_ring_mm3=dict(shut=[r3(vol(p, s)) for p in shut], open=[r3(vol(p, s)) for p in away], button_on_the_way_in=[r3(vol(p, s)) for p in way]),
               in_disc_mm3=[r3(vol(p, home)) for p in shut], in_the_opening_when_open_mm3=[r3(vol(p, path)) for p in away],
               bolt=save_(flat(k.bolt()), "coupon13-bolt"), buttons={n: save_(flat(k.button(leaf=t), True), f"coupon13-button-{n}") for n, t in LEAVES.items()})
    print(json.dumps(res))
    (HERE/"data/coupon13.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    at, hand, blade = (0, 0, 0), ((.5, -.9, -1.5), (0, 0, -1)), ((.5, -.9, 1.5), (0, 0, 1))
    col = lambda ps: [(p, (GOLD, MOVE)[i % 2], at) for i, p in enumerate(ps)]
    fig = plt.figure(figsize=(17, 6))
    show(fig.add_subplot(131), [(s, CUT, at), (home, TAN, at), *col(shut)], hand, "From the hand's side: nothing to see", zoom=1.25)
    show(fig.add_subplot(132), [(s, CUT, at), *col(away)], blade, "Open, from the cutting side", zoom=1.25)
    show(fig.add_subplot(133), [(s, CUT, at), *col(shut)], blade, "Shut, from the cutting side", zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .94, .01)
    fig.savefig(FIG/"coupon13.png", dpi=110)

    c = edge(12)
    cover = c.cut(box(-9, 30, -40, 40, k.ZB - .05, 30))          # the cutter cut open above the bolt
    o, h = k.Y_OPEN, k.Y_SHUT
    below, top = ((1.3, .55, 1.2), (0, 0, 1)), ((0, 0, 1), (1, 0, 0))
    pin = lambda p: k.button(p).intersect(box(-9, 30, -40, 40, 0, k.ZB - .05))
    views = [("The two parts", [(k.bolt(h), GOLD, (0, 13, 0)), (k.button(h).rotate(V(0, 0, 0), V(0, 1, 0), 180), MOVE, (9, -6, 4))], ((.7, -.6, 1.3), (0, 0, 1))),
             ("Open: the button slid one way", [(c, CUT, at), (k.bolt(o), GOLD, at), (k.button(o), MOVE, at)], below), ("Shut: slid the other way", [(c, CUT, at), (k.bolt(h), GOLD, at), (k.button(h), MOVE, at)], below),
             ("Cut open, open: bolt drawn back", [(cover, CUT, at), (k.bolt(o), GOLD, at), (pin(o), MOVE, at)], top), ("Cut open, shut: pin in the straight end", [(cover, CUT, at), (k.bolt(h), GOLD, at), (pin(h), MOVE, at)], top),
             ("From the hand's side, shut", [(c, CUT, at), (k.bolt(h), GOLD, at), (k.button(h), MOVE, at)], ((1.1, .5, -1.5), (0, 0, -1)))]
    fig = plt.figure(figsize=(17, 9.5))
    for i, (name, items, view) in enumerate(views):
        show(fig.add_subplot(2, 3, i + 1), items, view, name, zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"side.png", dpi=95)

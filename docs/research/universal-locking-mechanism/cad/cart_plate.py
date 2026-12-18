"""Test plate 17: one 45 mm round cutter, 8 high, with three slides with a snap-in cover (cartslide.py); six bolts, six buttons and six covers.
It fits the stamp discs of plates 5 to 8. Writes coupons/coupon17-*, data/coupon17.json, figures/coupon17.png and figures/cartridge.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/cart_plate.py
"""
import json
import math

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np

import cartslide as k
from cart_check import edge
from figures import CUT, FIG, MOVE, STAMP as TAN, show
from parts import GAP, HERE, HOME, V, WALL, box, put, slab, vol
from side_plate import GOLD, LIP, R, TOP, flat
from sideslide import rim_plan
from strong_plate import save
from thumb import notch



def ring(h=.22):
    """A small pit in the rim beside the first housing marks it."""
    cyl = lambda q, a, b: cq.Solid.makeCylinder(q, b - a, V(0, 0, a))
    cone = lambda r0, r1, a, b: cq.Solid.makeCone(r0, r1, b - a, V(0, 0, a))
    s = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + 2 - 1.5*(TOP - 4)/13, 4, TOP), cyl(R + LIP, 0, 2.5), cone(R + LIP, R + WALL, 2.5, 4))
    sites = [dict(p=(R*math.cos(a), R*math.sin(a)), angle=math.degrees(a), house=k.house_plan()) for a in (0, 2*math.pi/3, 4*math.pi/3)]
    plain = [((R + LIP)*math.cos(a), (R + LIP)*math.sin(a)) for a in np.linspace(0, 2*math.pi, 361)[:-1]]
    s = s.fuse(slab(rim_plan(plain, sites, h=h), 0, 2.5), *[put(k.body(), q) for q in sites]).cut(cyl(R + GAP, -1, TOP + 1))
    disc = cyl(R, 0, 4)
    for q in sites:
        for c in k.cuts():
            s = s.cut(put(c, q))
        disc = disc.cut(put(notch(), q))
    s = s.cut(cyl(.8, 1.7, 9).translate(V((R + 6)*math.cos(.5), (R + 6)*math.sin(.5), 0)))
    return s.clean(), disc.clean(), sites


def standing(b, end=1):
    """The button stands on its back end; the bolt (end = 0) lies on its side."""
    return flat(b.rotate(V(0, 0, 0), V(1, 0, 0), 90))


if __name__ == "__main__":
    path, r3, at = cq.Solid.makeCylinder(R + GAP, 40, V(0, 0, -12)), lambda v: round(v, 3), (0, 0, 0)
    hand, blade = ((.5, -.9, -1.5), (0, 0, -1)), ((.5, -.9, 1.5), (0, 0, 1))
    col = lambda ps: [(p, (GOLD, MOVE, CUT)[i % 3], at) for i, p in enumerate(ps)]
    for h in (.22, .2, .24, .18):
        s, disc, sites = ring(h)
        res = dict(note="Calculated from the CAD. Nothing printed.", ring=save(s, "coupon17-ring"), rim_resolution=h)
        if res["ring"]["closed_mesh"]:
            break
    home = disc.translate(V(0, 0, HOME))
    trio = lambda p, barbs=True: [x for q in sites for x in (put(k.bolt(p), q), put(k.button(p), q), put(k.cover(barbs), q))]
    shut, away = trio(k.Y_SHUT), trio(k.Y_OPEN)
    res |= dict(in_ring_mm3=dict(shut=[r3(vol(p, s)) for p in trio(k.Y_SHUT, False)], open=[r3(vol(p, s)) for p in trio(k.Y_OPEN, False)]),
                in_disc_mm3=[r3(vol(p, home)) for p in shut], in_the_opening_when_open_mm3=[r3(vol(p, path)) for p in away],
                bolt=save(standing(k.bolt(), 0), "coupon17-bolt"), button=save(standing(k.button()), "coupon17-button"), cover=save(flat(k.cover(), True), "coupon17-cover"))
    print(json.dumps(res), flush=True)
    (HERE/"data/coupon17.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    fig = plt.figure(figsize=(17, 6))
    show(fig.add_subplot(1, 3, 1), [(s, CUT, at), (home, TAN, at), *col(shut)], hand, "From the hand's side", zoom=1.25)
    show(fig.add_subplot(1, 3, 2), [(s, CUT, at), *col(away)], blade, "Open, from the cutting side", zoom=1.25)
    show(fig.add_subplot(1, 3, 3), [(s, CUT, at), *col(shut)], blade, "Shut, from the cutting side", zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .93, .01, .04)
    fig.savefig(FIG/"coupon17.png", dpi=90)

    c, o, h = edge(12), k.Y_OPEN, k.Y_SHUT
    cv, LC = k.cover(), (.35, .6, .85)
    low = box(-9, 30, -40, 40, 0, k.HOLD - .05)
    below, top = ((1.3, .55, 1.2), (0, 0, 1)), ((0, 0, 1), (1, 0, 0))
    cut = lambda p: [(c.cut(box(-9, 30, -40, 40, k.HOLD - .05, 30)), CUT, at), (cv.intersect(low), LC, at), (k.bolt(p).intersect(low), GOLD, at), (k.button(p).intersect(low), MOVE, at)]
    all_ = lambda p: [(c, CUT, at), (k.bolt(p), GOLD, at), (cv, LC, at), (k.button(p), MOVE, at)]
    views = [("The three parts", [(k.bolt(h), GOLD, (0, 16, 0)), (k.button(h), MOVE, (12, 0, 0)), (cv.rotate(V(0, 0, 0), V(1, 0, 0), 180), LC, (24, 0, 8))], ((.7, -.6, 1.3), (0, 0, 1))),
             ("Bolt in; button in the cover; both pressed in", [(c, CUT, at), (k.bolt(h), GOLD, at), (cv, LC, (0, 0, 7)), (k.button(h), MOVE, (0, 0, 7))], below), ("Shut", all_(h), below),
             ("Cut open, open: bolt drawn back", cut(o), top), ("Cut open, shut: bolt out", cut(h), top), ("Open", all_(o), below)]
    fig = plt.figure(figsize=(17, 9.5))
    for i, (name, items, view) in enumerate(views):
        show(fig.add_subplot(2, 3, i + 1), items, view, name, zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"cartridge.png", dpi=95)

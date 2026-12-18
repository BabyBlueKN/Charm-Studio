"""Test plate 20: one 45 mm round cutter, 8 high, with three housings for the half-turn knob under a cover (knob2.py); six knobs, six covers, six bolts and six
looser bolts (marked). It fits the stamp discs of plates 5 to 8. Writes coupons/coupon21-*, data/coupon21.json, figures/coupon21.png and figures/knob2.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/knob2_plate.py
"""
import json
import math

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np

import knob2 as k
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



def standing(b):
    """The bolt lies on its side."""
    return flat(b.rotate(V(0, 0, 0), V(1, 0, 0), 90))


if __name__ == "__main__":
    path, r3, at = cq.Solid.makeCylinder(R + GAP, 40, V(0, 0, -12)), lambda v: round(v, 3), (0, 0, 0)
    hand, blade = ((.5, -.9, -1.5), (0, 0, -1)), ((.5, -.9, 1.5), (0, 0, 1))
    col = lambda ps: [(p, (GOLD, MOVE, CUT)[i % 3], at) for i, p in enumerate(ps)]
    for h in (.22, .2, .24, .18):
        s, disc, sites = ring(h)
        res = dict(note="Calculated from the CAD. Nothing printed.", ring=save(s, "coupon21-ring"), rim_resolution=h)
        if res["ring"]["closed_mesh"]:
            break
    home = disc.translate(V(0, 0, HOME))
    pair = lambda t, bump=True: [x for q in sites for x in (put(k.bolt(t), q), put(k.knob(t), q), put(k.cover(False, bump), q))]
    shut, away = pair(0), pair(180)
    res |= dict(in_ring_mm3=dict(shut=[r3(vol(p, s)) for p in pair(0, False)], open=[r3(vol(p, s)) for p in pair(180, False)]),
                in_disc_mm3=[r3(vol(p, home)) for p in shut], in_the_opening_when_open_mm3=[r3(vol(p, path)) for p in away],
                bolt=save(standing(k.bolt()), "coupon21-bolt"), loose_bolt=save(standing(k.bolt(loose=.05)), "coupon21-bolt-loose"), knob=save(flat(k.knob()), "coupon21-knob"), cover=save(flat(k.cover()), "coupon21-cover"))
    print(json.dumps(res), flush=True)
    (HERE/"data/coupon21.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    fig = plt.figure(figsize=(17, 6))
    show(fig.add_subplot(1, 3, 1), [(s, CUT, at), (home, TAN, at), *col(shut)], hand, "From the hand's side", zoom=1.25)
    show(fig.add_subplot(1, 3, 2), [(s, CUT, at), *col(away)], blade, "Open, from the cutting side", zoom=1.25)
    show(fig.add_subplot(1, 3, 3), [(s, CUT, at), *col(shut)], blade, "Shut, from the cutting side", zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .93, .01, .04)
    fig.savefig(FIG/"coupon21.png", dpi=90)

    c = k.edge(12)
    below, top = ((1.3, .55, 1.2), (0, 0, 1)), ((0, 0, 1), (1, 0, 0))
    low = box(-9, 30, -40, 40, 0, k.ZF + .7)
    cv = k.cover()
    cut = lambda t: [(c.intersect(low), CUT, at), (k.bolt(t).intersect(low), GOLD, at), (k.knob(t).intersect(low), MOVE, at), (cv.intersect(low), (.35, .6, .85), at)]
    all_ = lambda t: [(c, CUT, at), (k.bolt(t), GOLD, at), (k.knob(t), MOVE, at), (cv, (.35, .6, .85), at)]
    views = [("The three parts", [(k.bolt(0), GOLD, (0, 16, 0)), (k.knob(0), MOVE, (6, 0, 0)), (cv, (.35, .6, .85), (18, 0, 0))], ((.7, -.6, 1.3), (0, 0, 1))),
             ("Bolt in; knob in the cover; both pressed in", [(c, CUT, at), (k.bolt(0), GOLD, at), (cv, (.35, .6, .85), (0, 0, 6)), (k.knob(0), MOVE, (0, 0, 6))], below),
             ("Shut: grip points at the stamp", all_(0), below),
             ("Cut through the springs, shut", cut(0), top), ("Cut through the springs, half way", cut(90), top),
             ("Open: half a turn", all_(180), below)]
    fig = plt.figure(figsize=(17, 9.5))
    for i, (name, items, view) in enumerate(views):
        show(fig.add_subplot(2, 3, i + 1), items, view, name, zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"knob2.png", dpi=95)

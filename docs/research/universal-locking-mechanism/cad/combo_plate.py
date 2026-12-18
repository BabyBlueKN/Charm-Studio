"""Test plate 23 (plate 22 revised after Codex's review LK-02; plate 22 was stopped before it printed): one 45 mm round cutter, 8 high, with six housings: three of the compact slide (cart4.py) at 0, 120 and 240 degrees and three of
the compact knob (knob3.py) at 60, 180 and 300. A stamp disc from plates 5 to 8 has three notches, so it locks with the slides as it is and with the
knobs turned 60 degrees. Loose parts: for the slides 3 bolts, 3 looser bolts, 4 buttons, 4 covers; for the knobs 3 bolts, 3 looser bolts, 3 knobs with
a grip, 3 knobs with a cross slot, 4 covers. Writes coupons/coupon23-*, data/coupon23.json, figures/coupon23.png and figures/knob3.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/combo_plate.py
"""
import json
import math

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np

import cart4 as sl
import knob3 as kn
from figures import CUT, FIG, MOVE, STAMP as TAN, show
from parts import GAP, HERE, HOME, V, WALL, box, put, slab, vol
from side_plate import GOLD, LIP, R, TOP, flat
from sideslide import rim_plan
from strong_plate import save
from thumb import notch

BLUE = (.35, .6, .85)
SLIDES, KNOBS = (0, 120, 240), (60, 180, 300)


def ring(h=.22):
    cyl = lambda q, a, b: cq.Solid.makeCylinder(q, b - a, V(0, 0, a))
    cone = lambda r0, r1, a, b: cq.Solid.makeCone(r0, r1, b - a, V(0, 0, a))
    s = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + 2 - 1.5*(TOP - 4)/13, 4, TOP), cyl(R + LIP, 0, 2.5), cone(R + LIP, R + WALL, 2.5, 4))
    site = lambda a, m: dict(p=(R*math.cos(math.radians(a)), R*math.sin(math.radians(a))), angle=a, house=m.house_plan(), m=m)
    sites = [site(a, sl) for a in SLIDES] + [site(a, kn) for a in KNOBS]
    plain = [((R + LIP)*math.cos(a), (R + LIP)*math.sin(a)) for a in np.linspace(0, 2*math.pi, 361)[:-1]]
    s = s.fuse(slab(rim_plan(plain, sites, h=h), 0, 2.5), *[put(q["m"].body(), q) for q in sites]).cut(cyl(R + GAP, -1, TOP + 1))
    for q in sites:
        for c in q["m"].cuts():
            s = s.cut(put(c, q))
    disc = cyl(R, 0, 4)
    for a in SLIDES:
        disc = disc.cut(put(notch(), site(a, sl)))
    s = s.cut(cyl(.8, 1.7, 9).translate(V((R + 6)*math.cos(.5), (R + 6)*math.sin(.5), 0)))          # a pit beside the first slide
    return s.clean(), disc.clean(), sites


def standing(b):
    return flat(b.rotate(V(0, 0, 0), V(1, 0, 0), 90))


def parts(q, shut, bumps=True, head="grip"):
    """The moving parts of one housing, shut or open."""
    if q["m"] is sl:
        p = sl.Y_SHUT if shut else sl.Y_OPEN
        return [put(sl.bolt(p), q), put(sl.button(p), q), put(sl.cover(bumps), q)]
    t = 0 if shut else 180
    return [put(kn.bolt(t), q), put(kn.knob(t, head), q), put(kn.cover(bumps, bumps), q)]


if __name__ == "__main__":
    path, r3, at = cq.Solid.makeCylinder(R + GAP, 40, V(0, 0, -12)), lambda v: round(v, 3), (0, 0, 0)
    hand, blade = ((.5, -.9, -1.5), (0, 0, -1)), ((.5, -.9, 1.5), (0, 0, 1))
    for h in (.22, .2, .24, .18):
        s, disc, sites = ring(h)
        res = dict(note="Calculated from the CAD. Nothing printed.", ring=save(s, "coupon23-ring"), rim_resolution=h)
        if res["ring"]["closed_mesh"]:
            break
    home = disc.translate(V(0, 0, HOME))
    turned = home.rotate(V(0, 0, 0), V(0, 0, 1), 60)
    slides, knobs = sites[:3], sites[3:]
    res |= dict(in_ring_mm3={w: {n: [r3(vol(p, s)) for q in qs for head in (("grip", "cross") if qs is knobs else ("grip",)) for p in parts(q, w == "shut", False, head)]
                                 for n, qs in (("slides", slides), ("knobs", knobs))} for w in ("shut", "open")},
                in_disc_mm3=dict(slides=[r3(vol(p, home)) for q in slides for p in parts(q, True)], knobs_with_the_disc_turned_60=[r3(vol(p, turned)) for q in knobs for p in parts(q, True)]),
                bite_in_disc_mm3=dict(slides=[r3(vol(put(sl.bolt(sl.Y_SHUT), q), cq.Solid.makeCylinder(R, 4, V(0, 0, HOME)))) for q in slides],
                                      knobs=[r3(vol(put(kn.bolt(0), q), cq.Solid.makeCylinder(R, 4, V(0, 0, HOME)))) for q in knobs]),
                in_the_opening_when_open_mm3=[r3(vol(p, path)) for q in sites for p in parts(q, False)],
                slide_bolt=save(standing(sl.bolt()), "coupon23-slide-bolt"), slide_bolt_loose=save(standing(sl.bolt(loose=.05)), "coupon23-slide-bolt-loose"),
                button=save(standing(sl.button()), "coupon23-button"), slide_cover=save(flat(sl.cover()), "coupon23-slide-cover"),
                knob_bolt=save(standing(kn.bolt()), "coupon23-knob-bolt"), knob_bolt_loose=save(standing(kn.bolt(loose=.05)), "coupon23-knob-bolt-loose"),
                knob_grip=save(flat(kn.knob(), True), "coupon23-knob-grip"), knob_cross=save(flat(kn.knob(head="cross"), True), "coupon23-knob-cross"),
                knob_cover=save(flat(kn.cover()), "coupon23-knob-cover"))
    print(json.dumps(res), flush=True)
    (HERE/"data/coupon23.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    col = lambda ps: [(p, (GOLD, MOVE, BLUE)[i % 3], at) for i, p in enumerate(ps)]
    shut = [p for q in sites for p in parts(q, True, head="cross" if q is knobs[1] else "grip")]
    slides_shut = [p for q in sites for p in parts(q, q in slides, head="cross" if q is knobs[1] else "grip")]
    away = [p for q in sites for p in parts(q, False, head="cross" if q is knobs[1] else "grip")]
    fig = plt.figure(figsize=(17, 6))
    show(fig.add_subplot(1, 3, 1), [(s, CUT, at), (home, TAN, at), *col(slides_shut)], hand, "Disc in, slides shut, knobs open (hand's side)", zoom=1.25)
    show(fig.add_subplot(1, 3, 2), [(s, CUT, at), *col(away)], blade, "All open, from the cutting side", zoom=1.25)
    show(fig.add_subplot(1, 3, 3), [(s, CUT, at), *col(shut)], blade, "All shut, from the cutting side", zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .93, .01, .04)
    fig.savefig(FIG/"coupon23.png", dpi=90)

    c, cv = kn.edge(12), kn.cover()
    below, top = ((1.3, .55, 1.2), (0, 0, 1)), ((0, 0, 1), (1, 0, 0))
    low = box(-9, 30, -40, 40, 0, kn.ZF + .7)
    cut = lambda t: [(c.intersect(low), CUT, at), (kn.bolt(t).intersect(low), GOLD, at), (kn.knob(t).intersect(low), MOVE, at), (cv.intersect(low), BLUE, at)]
    all_ = lambda t, h: [(c, CUT, at), (kn.bolt(t), GOLD, at), (kn.knob(t, h), MOVE, at), (cv, BLUE, at)]
    views = [("Knob with a grip, knob with a cross slot", [(kn.knob(0), MOVE, (0, -4, 0)), (kn.knob(0, "cross"), MOVE, (0, 5, 0))], ((.7, -.6, 1.3), (0, 0, 1))),
             ("Cross slot knob, shut", all_(0, "cross"), below), ("Grip knob, shut", all_(0, "grip"), below),
             ("Cut through the springs, shut", cut(0), top), ("Cut through the springs, half way", cut(90), top), ("Cross slot knob, open", all_(180, "cross"), below)]
    fig = plt.figure(figsize=(17, 9.5))
    for i, (name, items, view) in enumerate(views):
        show(fig.add_subplot(2, 3, i + 1), items, view, name, zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"knob3.png", dpi=95)

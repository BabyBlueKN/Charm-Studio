"""Test plate 14, for use if plate 13 fails: one 45 mm ring with two swing hooks and one sideways slide with an end plug, and its stamp disc.
Writes coupons/coupon14-*, data/coupon14.json, figures/coupon14.png and figures/backups.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/backup_plate.py
"""
import json
import math

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np

import plugslide as g
import sideslide as k
import swinghook as w
from backup_check import edge
from figures import CUT, FIG, MOVE, STAMP as TAN, show
from module_coupon import save
from parts import GAP, HERE, HOME, V, WALL, box, put, slab, vol
from side_plate import GOLD, LIP, R, TOP, flat
from thumb import notch

GREY = "#7a6fb0"
DOTS = dict(low=.15, middle=.25, high=.35)


def ring():
    cyl = lambda q, a, b: cq.Solid.makeCylinder(q, b - a, V(0, 0, a))
    cone = lambda r0, r1, a, b: cq.Solid.makeCone(r0, r1, b - a, V(0, 0, a))
    s = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + 2 - 1.5*(TOP - 4)/13, 4, TOP), cyl(R + LIP, 0, 2.5), cone(R + LIP, R + WALL, 2.5, 4))
    site = lambda a, house: dict(p=(R*math.cos(a), R*math.sin(a)), angle=math.degrees(a), house=house)
    sites = [site(0, w.house_plan()), site(2*math.pi/3, w.house_plan()), site(4*math.pi/3, k.house_plan(end=g.END))]
    kinds = [(w.body(), w.cuts() + w.dimples(), w.notch())]*2 + [(g.body(), g.cuts(), notch())]
    plain = [((R + LIP)*math.cos(a), (R + LIP)*math.sin(a)) for a in np.linspace(0, 2*math.pi, 361)[:-1]]
    s = s.fuse(slab(k.rim_plan(plain, sites), 0, 2.5), *[put(b, q) for q, (b, _, _) in zip(sites, kinds)]).cut(cyl(R + GAP, -1, TOP + 1))
    disc = cyl(R, 0, 4)
    for q, (_, cuts, n) in zip(sites, kinds):
        for c in cuts:
            s = s.cut(put(c, q))
        disc = disc.cut(put(n, q))
    return s.clean(), disc.clean(), sites


def on_side(s):
    s = s.rotate(V(0, 0, 0), V(1, 0, 0), 90)
    b = s.BoundingBox()
    return s.translate(V(-(b.xmin + b.xmax)/2, -(b.ymin + b.ymax)/2, -b.zmin))


if __name__ == "__main__":
    s, disc, (h0, h1, p0) = ring()
    home, path, r3 = disc.translate(V(0, 0, HOME)), cq.Solid.makeCylinder(R + GAP, 40, V(0, 0, -12)), lambda v: round(v, 3)
    q = math.radians(w.T["slotDeg"])
    slide = lambda p, sq=False: [put(k.bolt(p), p0), put(k.button(p, squeezed=sq), p0)]
    fixed = [put(g.plug(), p0), put(g.pin(), p0)]
    at_ = lambda a, p: [put(w.hook(a), h0), put(w.hook(a), h1), *slide(p), *fixed]
    shut, away = at_(0, k.Y_SHUT), at_(90, k.Y_OPEN)
    res = dict(note="Calculated from the CAD. Nothing printed.", ring=save(s, "coupon14-ring"), disc=save(disc, "coupon14-disc"),
               in_ring_mm3=dict(shut=[r3(vol(p, s)) for p in shut], open=[r3(vol(p, s)) for p in away], hook_turning=[r3(vol(put(w.hook(a, dot=0), h0), s)) for a in range(-45, 91, 15)],
                                hook_way_in=[r3(vol(put(w.hook(-45, dot=0).translate(V(d*math.cos(q), d*math.sin(q), 0)), h0), s)) for d in (0, 3, 6, 9)],
                                button_way_in=[r3(vol(put(k.button(k.Y_SHUT).translate(V(0, d, 0)), p0), s)) for d in (0, 2, 4, 7, 10)]),
               in_disc_mm3=[r3(vol(p, home)) for p in shut] + [r3(max(vol(put(w.hook(a), h0), home) for a in range(0, 91, 15)))], in_the_opening_when_open_mm3=[r3(vol(p, path)) for p in away],
               hooks={n: save(on_side(w.hook(0, d).translate(V(-w.C, 0, 0))), f"coupon14-hook-{n}") for n, d in DOTS.items()},
               bolt=save(flat(k.bolt()), "coupon14-bolt"), button=save(flat(k.button(), True), "coupon14-button"), plug=save(flat(g.plug()), "coupon14-plug"))
    print(json.dumps(res))
    (HERE/"data/coupon14.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    at, hand, blade = (0, 0, 0), ((.5, -.9, -1.5), (0, 0, -1)), ((.5, -.9, 1.5), (0, 0, 1))
    col = lambda ps: [(p, c, at) for p, c in zip(ps, (MOVE, MOVE, GOLD, MOVE, GREY, GOLD))]
    fig = plt.figure(figsize=(17, 6))
    for i, (n, items, view) in enumerate([("From the hand's side", [*col(shut), (home, TAN, at)], hand), ("Open, from the cutting side", col(away), blade), ("Shut, from the cutting side", col(shut), blade)]):
        show(fig.add_subplot(1, 3, i + 1), [(s, CUT, at), *items], view, n, zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .94, .01)
    fig.savefig(FIG/"coupon14.png", dpi=110)

    c = edge(12)
    e = box(GAP, WALL, -18, 24, 0, 12).fuse(slab(k.rim_plan([(-40, -60), (WALL + 5, -60), (WALL + 5, 60), (-40, 60)], [dict(p=(0, 0), angle=0, house=k.house_plan(end=g.END))]), 0, 2.5).intersect(box(GAP, 30, -18, 24, 0, 9)), g.body())
    for x in g.cuts():
        e = e.cut(x)
    e = e.clean()
    low, lie = ((1.3, .55, 1.2), (0, 0, 1)), [(k.bolt(k.Y_SHUT), GOLD, at), (k.button(k.Y_SHUT), MOVE, at)]
    views = [("Swing hook: the only part", [(w.hook(0), MOVE, at)], ((.5, -1, .6), (0, 0, 1))), ("Open: lies along the rim", [(c, CUT, at), (w.hook(90), MOVE, at)], low), ("Shut: turned a quarter", [(c, CUT, at), (w.hook(0), MOVE, at)], low),
             ("Slide with end plug: the parts", [(k.bolt(0), GOLD, (0, 15, 0)), (k.button(0), MOVE, (2, 1, 0)), (g.plug(), GREY, (3, -18, 0)), (g.pin(), GOLD, (4, -24, 2))], ((1, -.5, 1.3), (0, 0, 1))),
             ("The button goes in, then the plug", [(e, CUT, at), (k.bolt(k.Y_SHUT), GOLD, at), (k.button(k.Y_SHUT), MOVE, at), (g.plug(), GREY, (0, 7, 0)), (g.pin(), GOLD, (0, 0, 7))], low), ("Done: solid at both ends", [(e, CUT, at), *lie, (g.plug(), GREY, at), (g.pin(), GOLD, at)], low)]
    fig = plt.figure(figsize=(17, 9.5))
    for i, (n, items, view) in enumerate(views):
        show(fig.add_subplot(2, 3, i + 1), items, view, n, zoom=1.35)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"backups.png", dpi=95)

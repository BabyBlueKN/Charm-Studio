"""Test plate 18: one 45 mm round cutter, 8 high, with three housings (cart2.py): the first, next to the pit, for the press-to-unlock button, the other two
for the slide. Six bolts, four slide buttons and covers, two press buttons and covers. It fits the stamp discs of plates 5 to 8.
Writes coupons/coupon18-*, data/coupon18.json, figures/coupon18.png and figures/cartridge2.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/cart2_plate.py
"""
import json
import math

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np

import cart2 as k
from cart2_check import edge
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
        res = dict(note="Calculated from the CAD. Nothing printed.", ring=save(s, "coupon18-ring"), rim_resolution=h)
        if res["ring"]["closed_mesh"]:
            break
    home = disc.translate(V(0, 0, HOME))
    trio = lambda p, barbs=True: [x for i, q in enumerate(sites) for x in (put(k.bolt(p), q), put((k.press_button if i == 0 else k.button)(p), q), put((k.press_cover if i == 0 else k.cover)(barbs), q))]
    shut, away = trio(k.Y_SHUT), trio(k.Y_OPEN)
    res |= dict(in_ring_mm3=dict(shut=[r3(vol(p, s)) for p in trio(k.Y_SHUT, False)], open=[r3(vol(p, s)) for p in trio(k.Y_OPEN, False)]),
                in_disc_mm3=[r3(vol(p, home)) for p in shut], in_the_opening_when_open_mm3=[r3(vol(p, path)) for p in away],
                bolt=save(standing(k.bolt(), 0), "coupon18-bolt"), loose_bolt=save(standing(k.bolt(loose=.05), 0), "coupon18-bolt-loose"),
                loose_bolt_room_each_side_mm=round(k.K["side"] + .05, 2), loose_bolt_in_ring_mm3=[r3(vol(put(k.bolt(p, .05), q), s)) for q in sites for p in (k.Y_OPEN, k.Y_SHUT)], button=save(standing(k.button()), "coupon18-button"), cover=save(flat(k.cover(), True), "coupon18-cover"),
                press_button=save(standing(k.press_button()), "coupon18-press-button"), press_cover=save(flat(k.press_cover(), True), "coupon18-press-cover"))
    print(json.dumps(res), flush=True)
    (HERE/"data/coupon18.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    fig = plt.figure(figsize=(17, 6))
    show(fig.add_subplot(1, 3, 1), [(s, CUT, at), (home, TAN, at), *col(shut)], hand, "From the hand's side", zoom=1.25)
    show(fig.add_subplot(1, 3, 2), [(s, CUT, at), *col(away)], blade, "Open, from the cutting side", zoom=1.25)
    show(fig.add_subplot(1, 3, 3), [(s, CUT, at), *col(shut)], blade, "Shut, from the cutting side", zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .93, .01, .04)
    fig.savefig(FIG/"coupon18.png", dpi=90)

    c, o, h = edge(12), k.Y_OPEN, k.Y_SHUT
    cv, pc, LC = k.cover(), k.press_cover(), (.35, .6, .85)
    below = ((1.3, .55, 1.2), (0, 0, 1))
    flip = lambda x: x.rotate(V(0, 0, 0), V(1, 0, 0), 180)
    xm = (k.OL + k.AX1)/2
    side = lambda x: x.intersect(box(xm - .25, xm + .25, -40, 40, -9, 30))
    views = [("Slide: bolt, button, cover", [(k.bolt(h), GOLD, (0, 16, 0)), (k.button(h), MOVE, (12, 0, 0)), (flip(cv), LC, (24, 0, 8))], ((.7, -.6, 1.3), (0, 0, 1))),
             ("The bolt drops in from above, then the cover", [(c, CUT, at), (k.dropped_in(3, 1.95), GOLD, at), (cv, LC, (0, 0, 9)), (k.button(o), MOVE, (0, 0, 9))], below),
             ("Slide, shut", [(c, CUT, at), (k.bolt(h), GOLD, at), (cv, LC, at), (k.button(h), MOVE, at)], below),
             ("Press button and its cover", [(k.press_button(h), MOVE, (0, 0, 0)), (flip(pc), LC, (12, 0, 8))], ((.7, -.6, 1.3), (0, 0, 1))),
             ("Press button, shut", [(c, CUT, at), (k.bolt(h), GOLD, at), (pc, LC, at), (k.press_button(h), MOVE, at)], below),
             ("Cut through the tooth: locked in its notch", [(side(c), CUT, at), (side(pc), LC, at), (side(k.press_button(h)), MOVE, at)], ((1, 0, 0), (0, 0, 1)))]
    fig = plt.figure(figsize=(17, 9.5))
    for i, (name, items, view) in enumerate(views):
        show(fig.add_subplot(2, 3, i + 1), items, view, name, zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"cartridge2.png", dpi=95)

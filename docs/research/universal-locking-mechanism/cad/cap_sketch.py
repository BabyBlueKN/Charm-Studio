"""A sketch, not a checked design: plate 24's slide (cart5.py) with a wide cap on the button that rides on top of the cover (the owner's idea,
18 December 2026). The cap would snap onto the button's post once the cover is in.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/cap_sketch.py
"""
import cadquery as cq
import matplotlib.pyplot as plt

import cart5 as k
from cart5_check import edge
from figures import CUT, FIG, MOVE, show
from parts import V, box
from side_plate import GOLD

LC, CAP = (.35, .6, .85), (.95, .55, .25)
GAP_ABOVE, THICK = .2, 1.2          # the cap's gap over the cover, its thickness
X0, X1, LONG = k.CX0 + .2, k.EDGE - .8, 10.0          # across: from the tall wall's side of the cover to near the housing's edge


def lower(s):
    """The button as now, cut off just above the cover: its flanges below, its post through the slot."""
    return k.button(s).intersect(box(-9, 30, -40, 40, -5, k.ZT + GAP_ABOVE + .3))


def cap(s):
    yc = s + (k.BACK + k.FRONT)/2
    z0 = k.ZT + GAP_ABOVE
    c = cq.Workplane("XY").box(X1 - X0, LONG, THICK, centered=False).edges("|Z").fillet(1.2).edges(">Z").fillet(.4).val().translate(V(X0, yc - LONG/2, z0))
    for d in (-2.4, 0, 2.4):          # three low ribs for the thumb
        c = c.fuse(box(X0 + 1, X1 - 1, yc + d - .3, yc + d + .3, z0 + THICK - .05, z0 + THICK + .35))
    return c


if __name__ == "__main__":
    c, o, h, at = edge(), k.Y_OPEN, k.Y_SHUT, (0, 0, 0)
    cv = k.cover()
    iso, side = ((1.3, .55, 1.2), (0, 0, 1)), ((0, 1, 0), (0, 0, 1))
    across = lambda s: box(-9, 30, s + (k.BACK + k.FRONT)/2 - .01, 40, -5, 30)
    sec = lambda s: [(c.cut(across(s)), CUT, at), (cv.cut(across(s)), LC, at), (k.bolt(s).cut(across(s)), GOLD, at), (lower(s).cut(across(s)), MOVE, at), (cap(s).cut(across(s)), CAP, at)]
    views = [("Parts: cap, button, cover, bolt", [(cap(h), CAP, (0, 0, 5)), (lower(h), MOVE, at), (cv, LC, (0, 0, -2)), (k.bolt(h), GOLD, (0, 0, -6))], iso),
             ("Shut", [(c, CUT, at), (k.bolt(h), GOLD, at), (cv, LC, at), (lower(h), MOVE, at), (cap(h), CAP, at)], iso),
             ("Open", [(c, CUT, at), (k.bolt(o), GOLD, at), (cv, LC, at), (lower(o), MOVE, at), (cap(o), CAP, at)], iso),
             ("Cut across: the cover sandwiched between the cap and the button's flanges", sec(h), side)]
    fig = plt.figure(figsize=(17, 10))
    for i, (name, items, view) in enumerate(views):
        show(fig.add_subplot(2, 2, i + 1), items, view, name, zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"cap-sketch.png", dpi=90)
    print("cap", round(X1 - X0, 2), "wide", LONG, "long; top at", round(k.ZT + GAP_ABOVE + THICK + .35, 2))

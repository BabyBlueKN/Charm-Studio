"""Pictures of plate 27 (cart7.py, cap7.py): closed glued-in cover, deeper click, thicker solid cap.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/cap7_figure.py
"""
import matplotlib.pyplot as plt

import cart7 as k5
import cap7 as k
from cap7_check import edge
from figures import CUT, FIG, MOVE, show
from parts import V, box
from side_plate import GOLD

LC, CAP = (.35, .6, .85), (.95, .7, .2)

if __name__ == "__main__":
    c, cv, o, h, at = edge(), k5.cover(), k.Y_OPEN, k.Y_SHUT, (0, 0, 0)
    iso, top, under, side = ((1.3, .55, 1.2), (0, 0, 1)), ((0, 0, 1), (1, 0, 0)), ((.3, .4, -1.2), (0, 0, 1)), ((0, 1, 0), (0, 0, 1))
    across = lambda s, y: box(-9, 30, s + y, 40, -5, 30)
    sec = lambda s, y: [(p.cut(across(s, y)), col, at) for p, col in ((c, CUT), (cv, LC), (k.bolt(s), GOLD), (k.button(s), MOVE), (k.cap(s), CAP))]
    views = [("The parts: cap, button, cover, bolt", [(k.cap(h), CAP, (0, 0, 5)), (k.button(h), MOVE, at), (cv, LC, (0, 0, -2)), (k.bolt(h), GOLD, (0, 0, -6))], iso),
             ("Shut", [(c, CUT, at), (k.bolt(h), GOLD, at), (cv, LC, at), (k.button(h), MOVE, at), (k.cap(h), CAP, at)], iso),
             ("Open", [(c, CUT, at), (k.bolt(o), GOLD, at), (cv, LC, at), (k.button(o), MOVE, at), (k.cap(o), CAP, at)], iso),
             ("The cap from below: socket for the post and glue", [(k.cap(0), CAP, at)], ((.3, .4, -1.2), (0, 0, 1))),
             ("Cut across: cover between cap and flanges", sec(h, 0.0), side),
             ("Gluing: cap straight down onto the post", [(c, CUT, at), (k.bolt(0), GOLD, at), (cv, LC, at), (k.button(0), MOVE, at), (k.cap(0), CAP, (0, 0, 3))], iso)]
    fig = plt.figure(figsize=(17, 9.5))
    for i, (name, items, view) in enumerate(views):
        show(fig.add_subplot(2, 3, i + 1), items, view, name, zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"cartridge7.png", dpi=95)

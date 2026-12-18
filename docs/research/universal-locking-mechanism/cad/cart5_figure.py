"""Pictures of plate 24's slide (cart5.py, Codex's LK-03), beside plate 23's (cart4.py) for its cover.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/cart5_figure.py
"""
import matplotlib.pyplot as plt

import cart4 as k4
import cart5 as k
from cart5_check import edge
from figures import CUT, FIG, MOVE, show
from parts import V, box
from side_plate import GOLD

if __name__ == "__main__":
    c, o, h, at = edge(), k.Y_OPEN, k.Y_SHUT, (0, 0, 0)
    cv, LC = k.cover(), (.35, .6, .85)
    low = box(-9, 30, -40, 40, 0, k.HOLD - .05)
    below, top, under = ((1.3, .55, 1.2), (0, 0, 1)), ((0, 0, 1), (1, 0, 0)), ((.3, .4, -1.2), (0, 0, 1))
    cut = lambda p: [(c.cut(box(-9, 30, -40, 40, k.HOLD - .05, 30)), CUT, at), (cv.intersect(low), LC, at), (k.bolt(p).intersect(low), GOLD, at), (k.button(p).intersect(low), MOVE, at)]
    views = [("Plate 23's cover, from below", [(k4.cover(), LC, at)], under), ("Plate 24's cover, from below: thicker ends, bigger hooks", [(cv, LC, at)], under),
             ("Shut", [(c, CUT, at), (k.bolt(h), GOLD, at), (cv, LC, at), (k.button(h), MOVE, at)], below),
             ("Cut open, open: bolt drawn back", cut(o), top), ("Cut open, shut: bolt out", cut(h), top),
             ("Open", [(c, CUT, at), (k.bolt(o), GOLD, at), (cv, LC, at), (k.button(o), MOVE, at)], below)]
    fig = plt.figure(figsize=(17, 9.5))
    for i, (name, items, view) in enumerate(views):
        show(fig.add_subplot(2, 3, i + 1), items, view, name, zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"cartridge5.png", dpi=95)

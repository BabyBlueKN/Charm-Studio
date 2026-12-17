"""Pictures of the four locks of plate 10 on a straight piece of cutter. Writes figures/options-parts.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/options_figure.py
"""
import matplotlib.pyplot as plt

import options as o
from figures import CUT, FIG, MOVE, show
from options_check import edge
from options_plate import BLUE, GOLD, NAMES, inside

if __name__ == "__main__":
    fig = plt.figure(figsize=(17, 13))
    hand = ((1.1, -.8, -1.3), (0, 0, -1))
    # how far each part stands off along its way in: (out, towards the hand)
    apart = [[(9, 0, 0), (9, 0, 9)], [(0, 0, -15), (0, 0, -6), (15, 0, 0)], [(0, 0, -15), (0, 0, -7), (15, 0, 0)], [(0, 0, -15), (0, 0, -7), (15, 0, 0)]]
    for i, name in enumerate(NAMES):
        m = o.Stopped() if i == 0 else o.Socket()
        c = edge(m)
        for j, (title, shut) in enumerate((("parts", False), ("open", False), ("shut", True))):
            off = apart[i] if j == 0 else [(0, 0, 0)]*3
            show(fig.add_subplot(3, 4, 4*j + i + 1), [(c, CUT, (0, 0, 0)), *((p, col, d) for (p, col), d in zip(inside(i, shut), off))], hand, f"{name}: {title}", zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .96, .01, .05)
    fig.savefig(FIG/"options-parts.png", dpi=85)

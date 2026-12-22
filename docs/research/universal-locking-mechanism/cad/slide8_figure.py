"""Plate 27 and plate 29 side by side. Writes figures/slide8.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/slide8_figure.py
"""
import matplotlib.pyplot as plt

from figures import CUT, FIG, INK, MOVE, show
from parts import V, box
from side_plate import GOLD
from slide8 import new, old
from slide8_check import edge, size

LC, CAP, AT = (.35, .6, .85), (.95, .7, .2), (0, 0, 0)

if __name__ == "__main__":
    fig = plt.figure(figsize=(20, 11))
    iso, side, top = ((1.3, .55, 1.0), (0, 0, 1)), ((0, 1, 0), (0, 0, 1)), ((0, 0, 1), (1, 0, 0))
    for r, (m, name, high) in enumerate(((old, "BEFORE, plate 27", old.c.Z1 + old.c.K["ribHigh"]), (new, "AFTER, plate 29", new.c.Z1))):
        s, k, z = m.s, m.c, size(m, high)
        c, cv, h = edge(m), s.cover(), s.Y_SHUT
        letter = "ABCDEFGH"[4*r:]
        parts = [(c, CUT), (s.bolt(h), GOLD), (cv, LC), (k.button(h), MOVE), (k.cap(h), CAP)]
        half = box(-9, 30, h, 40, -5, 30)
        low = lambda y: [(p.intersect(box(-9, 30, -14, 14, -1, 3.95)), col, AT) for p, col in ((c, CUT), (cv, LC), (k.button(y), MOVE))]
        views = [([(p, col, AT) for p, col in parts], iso, f'{name}: shut, seen from the blade side\n{z["along_the_rim"]:.1f} mm along the rim'),
                 ([(p.cut(half), col, AT) for p, col in parts], side, f'{name}: cut across, seen along the rim\ncap top {z["cap_top_above_the_rim_face"]:.2f} mm above the rim face'),
                 (low(h), top, f"{name}: SHUT, cut level with the spring,\nseen from above"),
                 (low(0), top, f'{name}: HALF WAY, same cut.\n{"The spring rubs all the way" if r == 0 else "The spring is free: no drag"}')]
        for i, (items, view, title) in enumerate(views):
            ax = fig.add_subplot(2, 4, 4*r + i + 1)
            show(ax, items, view, zoom=1.25)
            ax.set_title(f"{letter[i]}  {title}", fontsize=11.5, color=INK, loc="left")
    fig.text(.01, .965, "The slide lock, before and after", fontsize=17, weight="bold", color=INK)
    fig.text(.01, .015, "Orange: cap.  Red: button.  Blue: cover with its spring.  Gold: bolt.  Green: cutter.   Calculated from the drawings. Neither plate has been printed.", fontsize=11.5, color=INK)
    fig.subplots_adjust(.01, .05, .99, .89, .02, .16)
    fig.savefig(FIG/"slide8.png", dpi=90)

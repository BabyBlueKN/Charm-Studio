"""The weak spot of the bolt: its wall behind the groove, before and after it was made thicker. Writes figures/strong-wall.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/strong_wall.py
"""
import importlib
import math

import matplotlib.pyplot as plt
import numpy as np

import parts
from figures import FIG, show
from parts import box, slab
from side_plate import GOLD

RED = "#d0453a"
CUT = 1.75          # where the cut goes along the rim: near the wall's thin end, where the groove runs out at the side


def drawn(floor, web):
    """Sizes, the rib's bolt with this groove floor and wall, and the wall alone."""
    k = parts.P["strong"]
    old = k["grooveFloor"], k["web"]
    k["grooveFloor"], k["web"] = floor, web
    import strongslide
    s = importlib.reload(strongslide)
    b, w = s.bolt(), s.HALF + s.K["slotGap"]*math.hypot(1, s.Q)
    behind = slab([(s.XC - 9*s.Q + w, -9), (30, -9), (30, 9), (s.XC + 9*s.Q + w, 9)], s.K["grooveFloor"], 9)
    res = dict(top=s.TOP, floor=s.K["grooveFloor"], web=s.K["web"], tail=s.TAIL, middle=s.XC), b.cut(behind), b.intersect(behind)
    k["grooveFloor"], k["web"] = old
    importlib.reload(strongslide)
    return res


def section(ax, s, body, wall, title):
    for shape, color in ((body, GOLD), (wall, RED)):
        for f in shape.intersect(box(-9, 30, CUT - .02, CUT, -9, 30)).Faces():
            if abs(f.Center().y - CUT) < 1e-4 and abs(f.normalAt().y) > .9:
                p = np.array([q.toTuple() for q in f.outerWire().positions(np.linspace(0, 1, 800))])
                ax.fill(p[:, 0], p[:, 2], fc=color, ec="#345", lw=.8)
    top, floor, web = s["top"], s["floor"], s["web"]
    x = s["tail"] - web - .15
    ax.annotate("", (x + .05, (top + floor)/2), (x - 1.6, (top + floor)/2), arrowprops=dict(arrowstyle="-|>", color="#222", lw=2))
    ax.text(x - 1.7, (top + floor)/2 + .25, "the rib pushes\nhere to unlock", ha="right", fontsize=9)
    ax.text(s["tail"] - web/2, top + .25, f"{web:.1f} thick\nat the end", ha="center", fontsize=10, color=RED, weight="bold")
    ax.text(s["middle"], floor - .45, f"groove {top - floor:.1f} deep", ha="center", fontsize=9)
    ax.set(aspect="equal", xlim=(-3.2, 7.2), ylim=(.6, 4.6))
    ax.set_title(title, fontsize=11)
    ax.axis("off")


if __name__ == "__main__":
    fig, axes = plt.subplots(2, 2, figsize=(14, 8.5), gridspec_kw=dict(width_ratios=(1, 1.4)))
    for row, (name, floor, web, note) in zip(axes, (("Before", 2.25, .6, "about one printed line: gives at about 5 N"), ("Now", 2.55, .9, "two lines and more: about 10 N"))):
        s, body, wall = drawn(floor, web)
        show(row[0], [(body, GOLD, (0, 0, 0)), (wall, "#d0453a", (0, 0, 0))], ((.9, -.8, 1.2), (0, 0, 1)), f"{name}: the wall behind the groove", zoom=1.1)
        section(row[1], s, body, wall, f"{name}, cut near the thin end of the wall: {note}")
    fig.text(.5, .01, "The bolt lies flat as printed, groove up. The red wall is pushed across its layers, which is the weak way for a print.", ha="center", fontsize=10)
    fig.subplots_adjust(.01, .05, .99, .95, .03, .12)
    fig.savefig(FIG/"strong-wall.png", dpi=95)

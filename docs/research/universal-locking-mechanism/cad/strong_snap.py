"""Cuts through the stronger sideways slide, across the rim: how the button goes in and what holds it. Writes figures/strong-snap.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/strong_snap.py
"""
import matplotlib.pyplot as plt
import numpy as np

import strongslide as k
from figures import CUT, FIG, MOVE
from parts import V, box
from strong_check import edge


def outlines(s, y):
    """The cut of `s` at y, as closed outlines of x and z. All edges are straight."""
    res = []
    for f in s.intersect(box(-9, 30, y - .02, y, -2, 30)).Faces():
        if abs(f.Center().y - y) > 1e-4:
            continue
        ends = [[(round(p.x, 4), round(p.z, 4)) for p in (e.startPoint(), e.endPoint())] for e in f.outerWire().Edges()]
        line = ends.pop(0)
        while ends:
            i = next(i for i, e in enumerate(ends) if line[-1] in e)
            a, b = ends.pop(i)
            line.append(b if a == line[-1] else a)
        res.append(np.array(line))
    return res


if __name__ == "__main__":
    c, b, h = edge(10, counter=True), k.button(), k.Y_SHUT
    tip, end = h + k.TIP_Y + .15, h + k.FRONT - .5
    fig, axes = plt.subplots(1, 4, figsize=(17, 5))
    for ax, (name, y, move) in zip(axes, [("Going in: the spring bends aside", tip, 1.3), ("In place, at the spring's tip", tip, 0), ("In place, in the button's stiff half", end, 0), ("Pulled: flat against flat", tip, "lift")]):
        for p in outlines(c, y):
            ax.fill(*p.T, fc=CUT, ec="#345", lw=.8)
        d = k.way(move) if move != "lift" else V(0, 0, k.K["under"])
        for p in outlines(b, y):
            p = p + (d.x, d.z)
            if move == 1.3 and p[:, 0].min() > k.FACE - 1 + d.x:
                p[:, 0] -= k.snap()["tip_gives_way_mm"]
            ax.fill(*p.T, fc=MOVE, ec="#345", lw=.8)
        ax.set(aspect="equal", xlim=(0, 10), ylim=(-.3, 9.3))
        ax.set_title(name, fontsize=11)
        ax.axis("off")
    axes[0].text(1.35, 7.5, "blade", ha="center", fontsize=9)
    axes[0].text(8.8, 6.1, "rim's edge", ha="center", fontsize=9)
    fig.subplots_adjust(.01, .01, .99, .9, .03)
    fig.savefig(FIG/"strong-snap.png", dpi=95)

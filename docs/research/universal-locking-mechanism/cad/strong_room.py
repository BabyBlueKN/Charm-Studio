"""Cuts that show the room round the rib and round the bolt's back end when it is drawn back. Writes figures/strong-room.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/strong_room.py
"""
import matplotlib.pyplot as plt
import numpy as np

import strongslide as k
from figures import CUT, FIG, MOVE
from parts import box
from side_plate import GOLD
from strong_check import edge


def cut(ax, s, axis, at, color):
    """Fills the cut of `s` across `axis` (y or z): along the rim and outwards, or outwards and up."""
    half = box(-9, 30, at - .02, at, -9, 30) if axis == "y" else box(-9, 30, -40, 40, at - .02, at)
    for f in s.intersect(half).Faces():
        if abs(getattr(f.Center(), axis) - at) > 1e-4 or abs(getattr(f.normalAt(), axis)) < .9:
            continue
        for w, fc in [(f.outerWire(), color), *[(w, "white") for w in f.innerWires()]]:
            p = np.array([q.toTuple() for e in [w] for q in e.positions(np.linspace(0, 1, 1500))])
            ax.fill(*((p[:, 0], p[:, 2]) if axis == "y" else (p[:, 1], p[:, 0])), fc=fc, ec="#345", lw=.7)


if __name__ == "__main__":
    fig, axes = plt.subplots(2, 3, figsize=(17, 9.5), gridspec_kw=dict(width_ratios=(1.3, 1.3, 1)))
    for row, (name, pin) in zip(axes, (("Rib", False), ("Pin", True))):
        c = edge(10, pin=pin)
        for ax, (title, s, axis, at) in zip(row, ((f"{name}, shut, seen from the cutting side", k.Y_SHUT, "z", 2.9), ("Open: the bolt's back end in its wide opening", k.Y_OPEN, "z", 2.9), ("Open, from the side: the opening's sloped roof", k.Y_OPEN, "y", 1.6))):
            for part, color in ((c, CUT), (k.bolt(s, pin), GOLD), (k.button(s, pin=pin), MOVE)):
                cut(ax, part, axis, at, color)
            ax.set(aspect="equal", xlim=(-11, 10) if axis == "z" else (-.5, 11), ylim=(-3.2, 10.6) if axis == "z" else (-.4, 10))
            ax.set_title(title, fontsize=11)
            ax.axis("off")
    fig.subplots_adjust(.01, .01, .99, .95, .03, .08)
    fig.savefig(FIG/"strong-room.png", dpi=95)

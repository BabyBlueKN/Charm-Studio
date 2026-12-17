"""The track that guides the bolt of the slide with the rib: seen from the cutting side at the track's height, open and shut, and cut across.
Writes figures/strong-track.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/strong_track.py
"""
import matplotlib.pyplot as plt
import numpy as np

import strongslide as k
from figures import CUT, FIG, MOVE
from parts import GAP, box
from side_plate import GOLD
from strong_check import edge

Z = 1.9          # half way up the track
TRACK = "#5f8f86"


def cut(ax, s, axis, at, color):
    """Fills the cut of `s` across `axis`: z gives along the rim and outwards, x gives along the rim and up."""
    half = {"z": box(-9, 30, -40, 40, at - .02, at), "x": box(at - .02, at, -40, 40, -9, 30)}[axis]
    for f in s.intersect(half).Faces():
        if abs(getattr(f.Center(), axis) - at) > 1e-4 or abs(getattr(f.normalAt(), axis)) < .9:
            continue
        for w, fc in [(f.outerWire(), color), *[(w, "white") for w in f.innerWires()]]:
            p = np.array([q.toTuple() for q in w.positions(np.linspace(0, 1, 1500))])
            ax.fill(p[:, 1], p[:, 0] if axis == "z" else p[:, 2], fc=fc, ec="#345", lw=.7)


def span(ax, y, x0, x1, text):
    ax.annotate("", (y, x0), (y, x1), arrowprops=dict(arrowstyle="<->", color="#c0392b", lw=1.6))
    ax.text(y + .3, (x0 + x1)/2, text, color="#c0392b", fontsize=10, va="center", weight="bold")


if __name__ == "__main__":
    c, n, mouth = edge(10), k.N, k.FO + k.K["gap"]
    end = k.TAIL + k.K["travel"] + k.RC["behind"]
    fig, axes = plt.subplots(1, 3, figsize=(17, 7.2), gridspec_kw=dict(width_ratios=(1, 1, 1.15)))
    for ax, (title, s) in zip(axes, (("Shut, seen from the cutting side, half way up the track", k.Y_SHUT), ("Open: the bolt drawn back, still in the track", k.Y_OPEN))):
        cut(ax, c, "z", Z, CUT)
        cut(ax, k.bolt(s), "z", Z, GOLD)
        x0, x1 = max(GAP, k.TIP + k.drawn_back(s)), min(end, k.TAIL + k.drawn_back(s))
        span(ax, n + .9, x0, min(x1, end), f"guided\n{min(x1, end) - x0:.1f} mm")
        ax.axhline(GAP, color="#888", lw=.8, ls=":")
        ax.text(-6.5, GAP - .5, "stamp's edge", fontsize=9, color="#666")
        ax.text(-6.5, mouth - .4, "track walls", fontsize=10, color="#234")
        ax.text(-6.5, 1.3, "cutter's wall", fontsize=9, color="#234")
        ax.set(aspect="equal", xlim=(-7, 7), ylim=(-3.2, 10.5))
        ax.set_title(title, fontsize=11)
        ax.axis("off")
    ax = axes[2]
    for part, color in ((c, CUT), (k.bolt(k.Y_SHUT), GOLD), (k.button(k.Y_SHUT), MOVE)):
        cut(ax, part, "x", 4.2, color)
    ax.annotate("0.15 room\neach side", (n + .08, Z), (n + 2.2, 1.0), fontsize=10, color="#c0392b", arrowprops=dict(arrowstyle="->", color="#c0392b"))
    ax.annotate("track", (-n - .35, 1.7), (-n - 3.2, .6), fontsize=10, color="#234", arrowprops=dict(arrowstyle="->", color="#234"))
    ax.text(0, -.6, "rim's flat face, on the print bed", ha="center", fontsize=9, color="#666")
    ax.text(0, k.K["bottom"] + .4, "button", ha="center", fontsize=10, color="#933")
    ax.set(aspect="equal", xlim=(-7, 7), ylim=(-1.2, 9))
    ax.set_title("Cut across, behind the cutter's wall: bolt, track, button", fontsize=11)
    ax.axis("off")
    fig.text(.5, .02, "The lower part of the bolt runs in the track from the cutter's wall to the far end, open and shut. Above the track the pocket is wide, so only the track steers the bolt.", ha="center", fontsize=10)
    fig.subplots_adjust(.01, .06, .99, .93, .04)
    fig.savefig(FIG/"strong-track.png", dpi=95)

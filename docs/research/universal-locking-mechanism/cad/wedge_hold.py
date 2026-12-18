"""How the button is held, plate 15 against plate 16: cut across the rim through the leaf's tip, where the long foot is deepest, lock open, beside the bolt. Writes figures/wedge-hold.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/wedge_hold.py
"""
import matplotlib.pyplot as plt
import numpy as np

import strong_check
import strongslide
import wedge_check
import wedgeslide
from figures import FIG
from parts import box
from side_plate import GOLD

GREY, RED = "#8fb3ad", "#d0453a"


def section(ax, shape, y, color):
    for f in shape.intersect(box(-9, 40, y - .02, y, -9, 30)).Faces():
        if abs(f.Center().y - y) < 1e-4 and abs(f.normalAt().y) > .9:
            p = np.array([q.toTuple() for q in f.outerWire().positions(np.linspace(0, 1, 1500))])
            ax.fill(p[:, 0], p[:, 2], fc=color, ec="#345", lw=.7)


def panel(ax, k, cutter, title, notes):
    s = k.Y_OPEN
    y = s + k.TIP_Y + 1.4
    section(ax, cutter, y, GREY)
    section(ax, k.bolt(s), y, GOLD)
    section(ax, k.button(s), y, RED)
    g = k.K["gap"]
    for x, z, text, ha in notes(k, g):
        ax.annotate(text, (x, z), (x + (-1.2 if ha == "right" else 1.2), z + 2.6), ha=ha, fontsize=9, arrowprops=dict(arrowstyle="-|>", color="#222", lw=1))
    ax.set(aspect="equal", xlim=(-3.5, 12), ylim=(0, 10.5))
    ax.set_title(title, fontsize=11)
    ax.axis("off")


if __name__ == "__main__":
    fig, axes = plt.subplots(1, 2, figsize=(16, 7.5))
    old = lambda k, g: [(k.FI + .1, k.HOLD + .05, f"blade side catch\n{k.K['lip'] - g:.2f} mm", "right"), (k.FO - .1, k.HOLD + .05, f"rim side catch\n{k.FO - k.OUT - g:.2f} mm", "left"),
                        (k.FI + .3, k.K["grooveFloor"] + .1, "well goes down to the groove's floor:\nroom for the button to tip", "right"), (k.FO - .3, k.K["grooveFloor"] + .1, "under the feet\nthe same", "left")]
    new = lambda k, g: [(k.FI + .1, k.HOLD + .05, f"blade side catch\n{k.K['lip'] - g:.2f} mm", "right"), (k.FO - .1, k.HOLD + .05, f"rim side catch\n{k.FO - k.OUT - g:.2f} mm", "left"),
                        (k.FI + .15, k.ZB + .2, f"bevel {k.K['lead']:.1f}: the wedge", "right"), (k.FO - .3, k.ZB - k.K["floorGap"], "the foot stands\non a floor", "left"), (k.FI + .3, k.ZB - .4, "the rib's lane stays deep", "right")]
    panel(axes[0], strongslide, strong_check.edge(), "Plate 15", old)
    panel(axes[1], wedgeslide, wedge_check.edge(), "Plate 16", new)
    fig.text(.5, .02, "Cut across the rim at the leaf's tip, lock open, beside the bolt. Grey: cutter, gold: bolt, red: button. The stamp is to the left, the cutting edge up.", ha="center", fontsize=10)
    fig.subplots_adjust(.01, .06, .99, .93, .03)
    fig.savefig(FIG/"wedge-hold.png", dpi=95)

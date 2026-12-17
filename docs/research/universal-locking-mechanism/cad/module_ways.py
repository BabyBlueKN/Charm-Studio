"""Sketch of four ways to hold a lock module in a cutter: figures/module-ways.png. Only the first is drawn in CAD (module.py); the others are ideas, not to scale.

    <python with matplotlib> docs/research/universal-locking-mechanism/cad/module_ways.py
"""
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon

from parts import HERE

CUT, MOD, MOVE, INK, METAL = "#8fb8b1", "#d9b04e", "#d9674c", "#1f2d3d", "#8a8f98"
fig, axes = plt.subplots(2, 2, figsize=(15, 9.4))


def poly(a, pts, c):
    a.add_patch(Polygon(pts, closed=True, fc=c, ec=INK, lw=1))


def rect(a, x0, x1, z0, z1, c):
    poly(a, [(x0, z0), (x1, z0), (x1, z1), (x0, z1)], c)


def slider(a, dx=0):
    poly(a, [(-2.6 + dx, 1.3), (4 + dx, 1.3), (4 + dx, -.3), (2.8 + dx, -1.4), (2.8 + dx, -2), (9.2 + dx, -2), (9.2 + dx, -1.4), (8 + dx, -.3), (8 + dx, 2.8), (-2.6 + dx, 2.8)], MOVE)


def base(a, title, text):
    a.set(xlim=(-5, 20), ylim=(10.5, -5), aspect="equal")
    a.axis("off")
    a.set_title(title, loc="left", fontsize=13, color=INK)
    a.text(-4.8, 10.2, text, fontsize=10.5, color=INK, va="bottom")
    poly(a, [(.35, 3.2), (2.35, 3.2), (1.6, 7.6), (.35, 7.6)], CUT)


def tag(a, t, xy, to):
    a.annotate(t, xy, to, fontsize=10, color=INK, ha="center", va="center", arrowprops=dict(arrowstyle="-|>", lw=.9, color=INK))


a = axes[0, 0]
base(a, "1  Clicks in (drawn in CAD, test plate 9)", "No tools, no glue, nothing to buy. Two hooks and a back edge hold it.")
rect(a, 11.8, 13, 0, 3, CUT)
poly(a, [(10.4, 0), (11.6, 0), (11.6, 1), (12.1, 1), (12.1, 2.4), (11.6, 2.9), (10.4, 2.9)], MOD)
slider(a)
tag(a, "back edge hooks under,\nfront is pressed down", (12, 1.6), (16.4, -3))

a = axes[0, 1]
base(a, "2  Held by two small screws (idea)", "Strongest hold and easy to service, but metal parts to buy, loosen and lose.")
poly(a, [(11.8, 0), (16, 0), (16, 3), (10.8, 3), (10.8, 2), (11.8, 2)], CUT)
rect(a, 10.2, 11.7, 0, 1.9, MOD)
rect(a, 11.2, 15, -.0, .9, MOD)
rect(a, 13, 14, -.6, 2.8, METAL)
rect(a, 12.4, 14.6, -1.1, -.4, METAL)
slider(a)
tag(a, "M2 screw; wider rim", (13.6, -1), (16.6, -3.4))

a = axes[1, 0]
base(a, "3  Clamps over a plain rim (idea)", "The cutter only needs a window. But the clamp stands 1 to 2 mm proud of\nthe face you press on, and grip on a plain rim is weak.")
rect(a, 2.35, 9.35, 0, 2.5, CUT)
poly(a, [(3, -.1), (3, -1.1), (11, -1.1), (11, 5.6), (2.8, 5.6), (2.8, 4.6), (9.6, 4.6), (9.6, -.1)], MOD)
poly(a, [(-2.6, 2.9), (14, 2.9), (14, 1.4), (15.2, 1.4), (15.2, 5.6), (14, 5.6), (14, 4.2), (-2.6, 4.2)], MOVE)
tag(a, "clamp", (10.4, 4.9), (9.6, 7.6))

a = axes[1, 1]
base(a, "4  Slides in from the side, along the rim (idea)", "Very strong in both directions, but it needs twice the length along the rim,\nso it misses small and wavy cutters.")
rect(a, 11.8, 13, 0, 3, CUT)
poly(a, [(10.4, 0), (11.6, 0), (12.5, 1.5), (11.6, 3), (10.4, 3)], MOD)
slider(a)
tag(a, "long sideways groove", (12.2, 1.5), (16.4, -3))
fig.subplots_adjust(.01, .01, .99, .95, .03, .1)
fig.savefig(HERE/"figures/module-ways.png", dpi=90)

"""Pictures of the lock as it is now (R23.5), from the repository's own research CAD in packages/kernel/research/duolock.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/current.py
"""
import sys

import matplotlib.pyplot as plt

from figures import CUT, FIG, MOVE, STAMP, dim, fill, frame, note, show
from parts import HERE

sys.path.insert(0, str(HERE.parents[2]/"packages/kernel/research/duolock"))
import lock as L

GREY, GOLD, BLUE = "#b9c1ca", "#e8c95a", "#7aa0c9"
st, rim, lever, rec, clip = L.stamp(), L.rim(), L.lever(), L.receiver(), L.clip()
halves = [L.half(1), L.half(-1)]
for n, s in dict(stamp=st, cutter=rim, lever=lever, receiver=rec, clip=clip, half=halves[0]).items():
    b = s.BoundingBox()
    print(n, [round(v, 2) for v in (b.xmin, b.xmax, b.ymin, b.ymax, b.zmin, b.zmax)])
low = rim.intersect(L.box(-20, 20, -20, 20, -6, 5))     # blade cut away
fig = plt.figure(figsize=(16, 5.6))
view = ((-.8, -1.1, .75), (0, 0, 1))
show(fig.add_subplot(121), [(st, STAMP, (12, 0, -2)), (low, CUT, (0, 0, -4)), (rec, BLUE, (12, 0, 9)), (lever, MOVE, (0, 0, 12)), (halves[0], GOLD, (0, 2.5, 22)), (halves[1], GOLD, (0, -2.5, 22)), (clip, GREY, (0, 0, -13))], view, "One of two locks, apart: lever, receiver, two pin halves, clip (blade cut away)", zoom=1.35)
show(fig.add_subplot(122), [(st, STAMP, (0, 0, 0)), (low, CUT, (0, 0, 0)), (rec, BLUE, (0, 0, 0)), (lever, MOVE, (0, 0, 0)), *((h, GOLD, (0, 0, 0)) for h in halves), (clip, GREY, (0, 0, 0))], view, "The same lock, put together and shut", zoom=1.35)
fig.subplots_adjust(0, 0, 1, .94, .01)
fig.savefig(FIG/"current-3d.png", dpi=120)
plt.close(fig)
fig, ax = plt.subplots(figsize=(13, 5.8))
for s, c in ((st, STAMP), (rim, CUT), (rec, BLUE), (lever, MOVE), *((h, GOLD) for h in halves), (clip, GREY)):
    fill(ax, s, "xz", .02, c)
frame(ax, (-14, 25), (-9, 8), "DuoLock now: section along the lever, shut. Dough side down")
note(ax, "clip must open from 3.20\nto 4.85 to go on this way", (-4.9, -3.7), (-9.5, -6.5))
note(ax, "pin in two halves", (-1.7, 4), (-3, 7))
note(ax, "lever", (15, 2.6), (17.5, 5.2))
note(ax, "receiver", (10, 5.2), (13, 7.2))
note(ax, "gap 0.13", (8, 3.6), (19.5, 3.6))
note(ax, "gap 0.10", (12, 1.1), (19.5, 1.2))
note(ax, "groove 2.05 deep:\n1.95 of 4.00 is left", (12.5, -3.2), (18.5, -7.6))
note(ax, "gap 0.12", (-4.9, .05), (-10.5, 1.5))
fig.savefig(FIG/"current-section.png", dpi=120)

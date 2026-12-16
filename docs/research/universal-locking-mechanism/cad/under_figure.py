"""Pictures of the hidden bolt next to the thumb bolt: figures/under-3d.png, under-section.png, under-all-sides.png and bolt-two-designs.png.
Also checks the bolt while the click lifts it, and on its way in from outside (data/under-moves.json).

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/under_figure.py
"""
import json

import matplotlib.pyplot as plt
import numpy as np

from figures import CUT, FIG, MOVE, STAMP, dim, fill, frame, note, show
from parts import GAP, HERE, V, WALL, box, vol
from thumb import REST, Thumb, notch
from under import B, TRAVEL, Under

LIP, at = WALL + B["lipExtension"], (0, 0, 0)


def edge(m):
    c = box(GAP, WALL, -17, 17, 0, 17).fuse(box(GAP, LIP, -17, 17, 0, 2.5), m.body([(WALL - .5, -9), (WALL - .5, 9)]))
    for t in m.cuts():
        c = c.cut(t)
    return c.clean()


m, old = Under(), Thumb()
cut, cut0 = edge(m), edge(old)
st = box(-11, 0, -17, 17, 0, 4).cut(notch()).translate(V(0, 0, REST))
shut, away = m.bolt(0), m.bolt(TRAVEL)
# lifted by the click, without the wings (they bend): everything else must stay free
stiff = m.bolt(0, ridge=False).cut(box(m.w0 - .01, 20, 3.35, 20, 0, 9), box(m.w0 - .01, 20, -20, -3.35, 0, 9))
up = B["ridge"]
res = dict(note="Calculated from the CAD, rigid.", lift_mm=up,
           lifted_overlap_cutter_mm3=round(max(vol(stiff.translate(V(float(q), 0, up)), cut) for q in np.linspace(0, TRAVEL, 12)), 4),
           lifted_overlap_stamp_mm3=round(max(vol(stiff.translate(V(float(q), 0, up)), st) for q in np.linspace(0, TRAVEL, 12)), 4),
           way_in_overlap_mm3=round(max(vol(m.bolt(float(q), ridge=False), cut) for q in np.linspace(TRAVEL, 14, 12)), 4),
           held_toward_hand_or_blade=dict(shut_moved_up_0_7=round(vol(stiff.translate(V(0, 0, .7)), cut), 2)))
print(res)
(HERE/"data/under-moves.json").write_text(json.dumps(res, indent=2) + "\n", newline="\n")

HAND, BLADE = ((.75, -.75, -1.3), (0, 0, -1)), ((1.0, -.75, .8), (0, 0, 1))
fig = plt.figure(figsize=(17, 11))
for i, (items, view, t) in enumerate((
        ([(cut, CUT, at), (shut, MOVE, at), (st, STAMP, at)], HAND, "Shut, from the hand's side: a smooth rim"),
        ([(cut, CUT, at), (shut, MOVE, at)], BLADE, "Shut, from the blade side: pinch the fin and pull it out"),
        ([(cut, CUT, at), (away, MOVE, at)], BLADE, "Open: the fin ends behind the rim's edge"),
        ([(cut, CUT, at), (shut, MOVE, (14, 0, 0))], BLADE, "It goes in from outside"))):
    show(fig.add_subplot(2, 2, i + 1), items, view, t, zoom=1.35)
fig.subplots_adjust(0, 0, 1, .96, .01, .06)
fig.savefig(FIG/"under-3d.png", dpi=110)
plt.close(fig)

fig, ax = plt.subplots(1, 2, figsize=(15, 8))
for a, q, t in ((ax[0], away, "In use: bolt open, the opening is free"), (ax[1], shut, "Stored: bolt shut, stamp held")):
    for s, c in ((cut, CUT), (st, STAMP), (q, MOVE)):
        fill(a, s, "xz", 0, c)
    frame(a, (-8, 14), (19, -4), t)
    a.plot([m.X1]*2, [-.4, 3.4], "--", lw=1.1, color="#335c8a")
note(ax[0], "the rim's edge\nbeside the bolt", (m.X1, .4), (12.4, -2.6))
note(ax[1], "fin: pinch it here, between\nthumb and finger, and pull", (m.x1 - .5, 6), (10, 11))
note(ax[1], "cutting edge", (1.2, 17), (5.5, 17.8))
dim(ax[1], (GAP, 4.8), (GAP - B["reach"], 4.8), f"{B['reach']:g} mm", (0, .7))
fig.subplots_adjust(.01, .01, .99, .94, .02)
fig.savefig(FIG/"under-section.png", dpi=110)
plt.close(fig)

k = shut.BoundingBox()
fig = plt.figure(figsize=(17, 9.5))
for i, (t, eye, up_) in enumerate((("Blade side: fin and wings", (.9, -.8, 1), 1), ("Underneath: click ridge and shoulders", (.9, -.8, -1.2), 1), ("Nose in front", (-1, -.8, .9), 1),
                                  ("From the blade side", (0, 0, 1), 0), (f"Outer face ({k.ylen:.1f} wide, {k.zlen:.1f} high)", (1, 0, 0), 1), (f"Side ({k.xlen:.1f} from nose to outer face)", (0, -1, 0), 1))):
    show(fig.add_subplot(2, 3, i + 1), [(shut, MOVE, at)], (eye, (0, 0, up_) if up_ else (-1, 0, 0)), t, zoom=1.3)
fig.subplots_adjust(0, 0, 1, .95, .02, .06)
fig.savefig(FIG/"under-all-sides.png", dpi=100)
plt.close(fig)

fig = plt.figure(figsize=(17, 11))
for i, (c, b, t) in enumerate(((cut0, old.bolt(0), "Thumb bolt"), (cut, shut, "Hidden bolt"))):
    show(fig.add_subplot(2, 2, i + 1), [(c, CUT, at), (b, MOVE, at), (st, STAMP, at)], HAND, f"{t}, shut, from the hand's side", zoom=1.35)
    show(fig.add_subplot(2, 2, i + 3), [(c, CUT, at), (b, MOVE, at)], BLADE, f"{t}, shut, from the blade side", zoom=1.35)
fig.subplots_adjust(0, 0, 1, .96, .01, .06)
fig.savefig(FIG/"bolt-two-designs.png", dpi=110)

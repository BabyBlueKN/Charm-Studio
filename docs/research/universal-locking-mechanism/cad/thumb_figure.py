"""Pictures of the thumb bolt: figures/thumb-3d.png, figures/thumb-section.png and figures/thumb-all-sides.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/thumb_figure.py
"""
import matplotlib.pyplot as plt

from figures import CUT, FIG, MOVE, STAMP, dim, fill, frame, note, show
from parts import GAP, V, WALL, box
from thumb import B, REST, TRAVEL, Thumb, notch

LIP = WALL + B["lipExtension"]
m, at = Thumb(), (0, 0, 0)
cut = box(GAP, WALL, -17, 17, 0, 12).fuse(box(GAP, LIP, -17, 17, 0, 2.5), m.body([(WALL - .5, -9), (WALL - .5, 9)]))
for c in m.cuts():
    cut = cut.cut(c)
cut = cut.clean()
st = box(-11, 0, -17, 17, 0, 4).cut(notch()).translate(V(0, 0, REST))
shut, away = m.bolt(0), m.bolt(TRAVEL)
HAND, BLADE = ((.75, -.75, -1.3), (0, 0, -1)), ((1.0, -.7, .9), (0, 0, 1))
fig = plt.figure(figsize=(17, 10.4))
for i, (items, view, t) in enumerate((
        ([(cut, CUT, at), (away, MOVE, at), (st, STAMP, at)], HAND, "Open, seen from the hand's side"),
        ([(cut, CUT, at), (shut, MOVE, at), (st, STAMP, at)], HAND, "Shut: pushed in with the thumb"),
        ([(cut, CUT, at), (shut, MOVE, (11, 0, 0))], BLADE, "Blade side: the bolt goes in from outside"),
        ([(cut, CUT, at), (shut, MOVE, at)], ((-1.0, -.7, .8), (0, 0, 1)), "Shut, from inside: the nose reaches 3 mm in"))):
    show(fig.add_subplot(2, 2, i + 1), items, view, t, zoom=1.35)
fig.subplots_adjust(0, 0, 1, .96, .01, .06)
fig.savefig(FIG/"thumb-3d.png", dpi=110)
plt.close(fig)

fig, ax = plt.subplots(1, 2, figsize=(15, 7))
for a, q, t in ((ax[0], away, "In use: bolt open, the opening is free"), (ax[1], shut, "Stored: bolt shut, stamp held")):
    for s, c in ((cut, CUT), (st, STAMP), (q, MOVE)):
        fill(a, s, "xz", 0, c)
    frame(a, (-8, 13), (13, -6.5), t)
    a.text(1.4, 12.7, "blade this way", ha="center", fontsize=9)
note(ax[0], "thumb pushes here to shut", (m.x1 + TRAVEL, -1.7), (9.5, -5.2))
ax[0].plot([m.X1]*2, [-.4, 3.4], "--", lw=1.1, color="#335c8a")
note(ax[0], "the rim's edge beside the bolt:\na squeezing hand meets it first", (m.X1, 3.2), (9.6, 5.8))
note(ax[1], "thumb pushes here to open", (B["buttonInner"], -1.7), (-3.6, -5.2))
dim(ax[1], (GAP, 4.7), (GAP - B["reach"], 4.7), f"{B['reach']:g} mm", (0, .6))
fig.subplots_adjust(.01, .01, .99, .94, .02)
fig.savefig(FIG/"thumb-section.png", dpi=110)
plt.close(fig)

b = m.bolt(0)
k = b.BoundingBox()
SHOTS = (("Hand's side: the button", (.9, -.8, -1.2), -1), ("Blade side: block and wings", (.9, -.8, 1.2), 1), ("Nose in front", (-1, -.8, .9), 1),
         (f"Button from above ({B['button']:g} x {m.x1 - B['buttonInner']:.1f})", (0, 0, -1), 0), (f"Outer face ({k.ylen:.1f} wide, {k.zlen:.1f} high)", (1, 0, 0), -1), (f"Side ({k.xlen:.1f} from nose to outer face)", (0, -1, 0), -1))
fig = plt.figure(figsize=(17, 9.5))
for i, (t, eye, up) in enumerate(SHOTS):
    show(fig.add_subplot(2, 3, i + 1), [(b, MOVE, at)], (eye, (0, 0, up) if up else (-1, 0, 0)), t, zoom=1.3)
fig.subplots_adjust(0, 0, 1, .95, .02, .06)
fig.savefig(FIG/"thumb-all-sides.png", dpi=100)

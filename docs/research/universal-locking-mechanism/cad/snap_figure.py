"""Pictures of version 3 of the captive thumb bolt: figures/snap-3d.png and snap-section.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/snap_figure.py
"""
import matplotlib.pyplot as plt

from figures import CUT, FIG, MOVE, STAMP, fill, frame, note, show
from parts import V, box
from slider_check import edge
from snap import B, REST, Snap, TRAVEL
from thumb import notch

m, at, GLUE = Snap(), (0, 0, 0), "#d9b04e"
cut = edge(m)
st = box(-11, 0, -17, 17, 0, 4).cut(notch()).translate(V(0, 0, REST))
HAND, BLADE = ((.75, -.75, -1.3), (0, 0, -1)), ((1.0, -.6, 1.5), (0, 0, 1))
fig = plt.figure(figsize=(17, 16))
for i, (items, view, t) in enumerate((
        ([(cut, CUT, at), (m.bolt(0), MOVE, at), (st, STAMP, at)], HAND, "Shut"),
        ([(cut, CUT, at), (m.bolt(TRAVEL), MOVE, at), (st, STAMP, at)], HAND, "Open: the button still hides the slot"),
        ([(cut, CUT, at), (m.slide(), MOVE, (2, 0, 10))], BLADE, "1: lay the slider in from the blade side, nose first"),
        ([(cut, CUT, at), (m.slide(), MOVE, at), (m.button(), GLUE, (0, 0, -9))], HAND, "2: press the button in until it snaps; no glue"),
        ([(m.button().rotate(V(4, 0, 0), V(4, 1, 0), 180), GLUE, (-8, -6, 0)), (m.slide(), MOVE, (6, 4, 0))], BLADE, "The two parts"),
        ([(cut, CUT, at), (m.slide(), MOVE, at), (m.button(), GLUE, at)], BLADE, "Together, from the blade side"))):
    show(fig.add_subplot(3, 2, i + 1), items, view, t, zoom=1.35)
fig.subplots_adjust(0, 0, 1, .97, .01, .05)
fig.savefig(FIG/"snap-3d.png", dpi=100)
plt.close(fig)

fig, ax = plt.subplots(1, 3, figsize=(21, 8))
for a, q, t in ((ax[0], 0, "From the blade side, shut"), (ax[1], TRAVEL, "Open")):
    for s, c in ((cut, CUT), (m.slide().translate(V(q, 0, 0)), MOVE), (m.button().translate(V(q, 0, 0)), GLUE)):
        fill(a, s, "xy", 2.2, c)
    frame(a, (-4, 13), (-10, 10), t)
note(ax[0], "one hill on each side;\nthe bump leans on its round corner", (m.bump + TRAVEL/2, B["hill"] + .1), (3, 9.4))
note(ax[0], "long leg = spring", (m.x0 + .4, 4.6), (-2, 3.4))
note(ax[0], "two tines close\nbehind the button's neck", (5.4, 1.2), (8.6, 2.6))
for s, c in ((cut, CUT), (m.slide(), MOVE), (m.button(), GLUE)):
    fill(ax[2], s.rotate(V(0, 0, 0), V(0, 0, 1), -90), "xz", .3 - m.p1, c)
frame(ax[2], (-9.5, 9.5), (6, -3), "Across the button: its head locks over the tines")
fig.subplots_adjust(.01, .01, .99, .94, .02)
fig.savefig(FIG/"snap-section.png", dpi=110)

"""Pictures of the captive thumb bolt: figures/slider-3d.png and slider-section.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/slider_figure.py
"""
import matplotlib.pyplot as plt

from figures import CUT, FIG, MOVE, STAMP, fill, frame, note, show
from parts import V, box
from slider import B, REST, Slider, TRAVEL
from slider_check import edge
from thumb import notch

m, at = Slider(), (0, 0, 0)
cut = edge(m)
st = box(-11, 0, -17, 17, 0, 4).cut(notch()).translate(V(0, 0, REST))
shut, away, low = m.bolt(0), m.bolt(TRAVEL), m.bolt(0, height=B["buttonLow"])
HAND, BLADE = ((.75, -.75, -1.3), (0, 0, -1)), ((1.0, -.75, 1.1), (0, 0, 1))
GLUE = "#d9b04e"
fig = plt.figure(figsize=(17, 16))
for i, (items, view, t) in enumerate((
        ([(cut, CUT, at), (shut, MOVE, at), (st, STAMP, at)], HAND, "Shut, high button (3.4)"),
        ([(cut, CUT, at), (low, MOVE, at), (st, STAMP, at)], HAND, "Shut, low button (2.4)"),
        ([(cut, CUT, at), (away, MOVE, at), (st, STAMP, at)], HAND, "Open: the button still hides the slot"),
        ([(cut, CUT, at), (shut, MOVE, at)], BLADE, "Blade side: the pocket is closed all round"),
        ([(cut, CUT, at), (m.slide(), MOVE, (2, 0, 9))], BLADE, "Putting it together, 1: lay the slider in, nose first"),
        ([(cut, CUT, at), (m.slide(), MOVE, at), (m.button(), GLUE, (0, 0, -9))], HAND, "2: one drop of glue, press the button in from the hand's side"))):
    show(fig.add_subplot(3, 2, i + 1), items, view, t, zoom=1.35)
fig.subplots_adjust(0, 0, 1, .97, .01, .05)
fig.savefig(FIG/"slider-3d.png", dpi=100)
plt.close(fig)

fig, ax = plt.subplots(1, 2, figsize=(15, 7))
for a, q, t in ((ax[0], TRAVEL, "Open: the post stands against solid plastic"), (ax[1], 0, "Shut: the stamp is held")):
    for s, c in ((cut, CUT), (st, STAMP), (m.slide().translate(V(q, 0, 0)), MOVE), (m.button().translate(V(q, 0, 0)), GLUE)):
        fill(a, s, "xz", 0, c)
    frame(a, (-8, 13), (11, -6.5), t)
note(ax[0], "the slot ends here:\nit cannot come out", (m.slot1, .6), (11, 5.6))
note(ax[1], "button (yellow), glued\ninto the slider (red)", (m.p0 + .8, 2.2), (6.5, 7))
fig.subplots_adjust(.01, .01, .99, .94, .02)
fig.savefig(FIG/"slider-section.png", dpi=110)

"""Pictures of the captive thumb bolt: figures/slider-3d.png and slider-section.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/slider_figure.py
"""
import matplotlib.pyplot as plt

from figures import CUT, FIG, MOVE, STAMP, fill, frame, note, show
from parts import V, box
from slider import B, F, REST, Slider, TRAVEL
from slider_check import edge
from thumb import notch

m, at = Slider(), (0, 0, 0)
cut = edge(m)
st = box(-11, 0, -17, 17, 0, 4).cut(notch()).translate(V(0, 0, REST))
shut, away = m.bolt(0), m.bolt(TRAVEL)
HAND, BLADE = ((.75, -.75, -1.3), (0, 0, -1)), ((1.0, -.75, 1.1), (0, 0, 1))
GLUE = "#d9b04e"
fig = plt.figure(figsize=(17, 16))
for i, (items, view, t) in enumerate((
        ([(cut, CUT, at), (shut, MOVE, at), (st, STAMP, at)], HAND, "Shut: the button is 2 high"),
        ([(cut, CUT, at), (m.slide().rotate(V(m.mid, 0, 0), V(m.mid, 1, 0), 180), MOVE, (1.5, 0, 16))], BLADE, "The slider turned over: thick arms, big bumps; below, the two hollows on each side"),
        ([(cut, CUT, at), (away, MOVE, at), (st, STAMP, at)], HAND, "Open: the button still hides the slot"),
        ([(cut, CUT, at), (shut, MOVE, at)], BLADE, "Blade side: the pocket is closed all round"),
        ([(cut, CUT, at), (m.slide(), MOVE, (2, 0, 9))], BLADE, "Putting it together, 1: lay the slider in, nose first"),
        ([(cut, CUT, at), (m.slide(), MOVE, at), (m.button(), GLUE, (0, 0, -9))], HAND, "2: one drop of glue, press the button in from the hand's side"))):
    show(fig.add_subplot(3, 2, i + 1), items, view, t, zoom=1.35)
fig.subplots_adjust(0, 0, 1, .97, .01, .05)
fig.savefig(FIG/"slider-3d.png", dpi=100)
plt.close(fig)

fig, ax = plt.subplots(1, 3, figsize=(21, 6.6))
y = B["half"] - .1 - B["bumpLength"]/2          # through one bump
for q, c in ((0, MOVE), (TRAVEL, "#eec2b8")):
    fill(ax[2], m.slide().intersect(box(-9, 20, y - .05, y + .05, 0, 9)).translate(V(q, -y, 0)), "xz", 0, c)
fill(ax[2], cut.intersect(box(-9, 20, y - .05, y + .05, -1, 9)).translate(V(0, -y, 0)), "xz", 0, CUT)
frame(ax[2], (1.6, 12.6), (3.8, -.6), "Through one bump: shut (dark) and open (pale)")
note(ax[2], "one low hill\nbetween two hollows", (m.mid + TRAVEL/2, F), (5.9, 3.4))
for a, q, t in ((ax[0], TRAVEL, "Open: the post stands against solid plastic"), (ax[1], 0, "Shut: the stamp is held")):
    for s, c in ((cut, CUT), (st, STAMP), (m.slide().translate(V(q, 0, 0)), MOVE), (m.button().translate(V(q, 0, 0)), GLUE)):
        fill(a, s, "xz", 0, c)
    frame(a, (-8, 13), (11, -6.5), t)
note(ax[0], "the slot ends here:\nit cannot come out", (m.slot1, .6), (11, 5.6))
note(ax[1], "button (yellow), glued\ninto the slider (red)", (m.p0 + .8, 2.2), (6.5, 7))
fig.subplots_adjust(.01, .01, .99, .94, .02)
fig.savefig(FIG/"slider-section.png", dpi=110)

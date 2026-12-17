"""Pictures of the lock module: figures/module-3d.png, module-section.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/module_figure.py
"""
import matplotlib.pyplot as plt

import module as m
from figures import CUT, FIG, MOVE, STAMP, fill, frame, note, show
from module_check import STAMP as ST, edge
from parts import V

FRAME, T, at = "#d9b04e", m.TRAVEL, (0, 0, 0)
cut, f, s = edge(), m.frame(), m.slider()
F = m.seat(f)
HAND, BLADE = ((.75, -.75, -1.3), (0, 0, -1)), ((1.0, -.6, 1.5), (0, 0, 1))
UP = ((.9, -1.1, 1.2), (0, 0, 1))
fig = plt.figure(figsize=(17, 16))
for i, (items, view, t) in enumerate((
        ([(f, FRAME, at), (s.translate(V(T, 0, 0)), MOVE, at)], UP, "The module as it is printed: the slider is already inside"),
        ([(f, FRAME, at), (s, MOVE, (0, 0, 9))], UP, "The slider lifted out of the frame, only to show the parts"),
        ([(cut, CUT, at), (F, FRAME, (0, 0, -11)), (m.bolt(T), MOVE, (0, 0, -11))], HAND, "The module goes into the cutter from the hand's side"),
        ([(cut, CUT, at), (F, FRAME, at), (m.bolt(T), MOVE, at), (ST, STAMP, at)], HAND, "In place, open"),
        ([(cut, CUT, at), (F, FRAME, at), (m.bolt(0), MOVE, at), (ST, STAMP, at)], HAND, "Shut"),
        ([(cut, CUT, at), (F, FRAME, at), (m.bolt(0), MOVE, at)], BLADE, "Shut, from the blade side"))):
    show(fig.add_subplot(3, 2, i + 1), items, view, t, zoom=1.35)
fig.subplots_adjust(0, 0, 1, .97, .01, .05)
fig.savefig(FIG/"module-3d.png", dpi=100)
plt.close(fig)

fig, ax = plt.subplots(1, 3, figsize=(23, 9))
for a, q, t in ((ax[0], 0, "Shut (cut 1 mm above the blade side)"), (ax[1], T, "Open, as printed")):
    for b, c in ((cut, CUT), (F, FRAME), (m.bolt(q), MOVE)) + (((ST, STAMP),) if a is ax[0] else ()):
        fill(a, b, "xy", m.ZB - 1.0, c)
    frame(a, (-4.5, 14), (-10.5, 10.5), t)
note(ax[0], "spring: forward, round, and back\nto a bump behind the slider", (m.TURN + .5, 6), (1.5, 9.7))
note(ax[0], "fixed spine: the\nslider's only way", (9.4, .3), (11.6, 9.6))
note(ax[1], "bump now in front", (m.XB, 4.6), (9.5, 9.7))
for b, c in ((cut, CUT), (F, FRAME), (m.bolt(0), MOVE)):
    fill(ax[2], b.rotate(V(0, 0, 0), V(0, 0, 1), -90), "xz", -5.4, c)
frame(ax[2], (-9.5, 9.5), (5.5, -3.2), "Across the slider: the spine's two ridges hold it from inside")
fig.subplots_adjust(.01, .01, .99, .94, .02)
fig.savefig(FIG/"module-section.png", dpi=100)

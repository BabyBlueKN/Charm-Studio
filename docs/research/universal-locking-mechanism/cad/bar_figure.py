"""Close-up of the flat bolt: figures/bar-3d.png and figures/bar-section.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/bar_figure.py
"""
import matplotlib.pyplot as plt

from bar import B, Bar, TAG, TRAVEL
from figures import CUT, FIG, MOVE, STAMP, dim, fill, frame, note, show
from parts import GAP, SLIDE_HOME, V, WALL, box, notch_tool

LIP5 = WALL + B["lipExtension"]
m, at = Bar(), (0, 0, 0)
cut = box(GAP, WALL, -17, 17, 0, 12).fuse(box(GAP, LIP5, -17, 17, 0, 2.5), m.body([(WALL - .5, -9), (WALL - .5, 9)])).cut(box(-5, GAP, -20, 20, -1, 20))
for c in m.cuts():
    cut = cut.cut(c)
cut = cut.clean()
st = box(-9, 0, -17, 17, 0, 4).cut(notch_tool(B["notchWidth"])).translate(V(0, 0, SLIDE_HOME))
shut, away = m.bolt(0), m.bolt(TRAVEL)
BLADE, HAND = ((1.0, -.7, .9), (0, 0, 1)), ((.6, -.6, -1.6), (0, 0, -1))
fig = plt.figure(figsize=(17, 5.4))
show(fig.add_subplot(131), [(cut, CUT, at), (shut, MOVE, (9, 0, 0))], BLADE, "Seen from the blade side: the bolt goes in from outside", zoom=1.3)
show(fig.add_subplot(132), [(cut, CUT, at), (away, MOVE, at)], BLADE, "Open: the bolt lies behind the rim's edge", zoom=1.3)
show(fig.add_subplot(133), [(cut, CUT, at), (shut, MOVE, at), (st, STAMP, at)], HAND, "Shut, from the hand's side: only a smooth rim", zoom=1.3)
fig.subplots_adjust(0, 0, 1, .93, .01)
fig.savefig(FIG/f"bar-3d{TAG}.png", dpi=120)
plt.close(fig)
fig, ax = plt.subplots(1, 2, figsize=(14, 5.6))
for a, q, t in ((ax[0], away, "In use: bolt open, behind the rim's edge"), (ax[1], shut, "Stored: bolt in, stamp held")):
    for s, c in ((cut, CUT), (st, STAMP), (q, MOVE)):
        fill(a, s, "xz", 0, c)
    frame(a, (-6, 11), (9, -2.5), t)
note(ax[0], "your fingers squeeze here:\nthey meet the rim first", (m.X1, .5), (7.2, -1.6))
note(ax[0], "small tab to slide it\nwith a fingertip", (m.x1 + TRAVEL - .5, 3.9), (7.2, 6.6))
note(ax[1], "click ridge in its groove", (m.x0 + 1.2, .8), (2.2, -1.7))
fig.tight_layout()
fig.savefig(FIG/f"bar-section{TAG}.png", dpi=120)

# the bolt alone, from all sides
b = m.bolt(0)
k = b.BoundingBox()
print("bolt, mm:", round(k.ylen, 2), "wide,", round(k.xlen, 2), "nose to outer face,", round(k.zlen, 2), "high")
ROUND = (("Blade side, outer end in front", (1, -.9, 1.1)), ("Blade side, nose in front", (-1, -.9, 1.1)),
         ("Turned over, outer end in front", (1, -.9, -1.1)), ("Turned over, nose in front", (-1, -.9, -1.1)))
FLAT = ((f"Top: the fingertip grip ({B['ribWidth']:g} wide)", (0, 0, 1), (-1, 0, 0)), ("Underneath: the click ridge", (0, 0, -1), (-1, 0, 0)),
        (f"Outer face ({k.ylen:.1f} wide, {k.zlen:.1f} high)", (1, 0, 0), (0, 0, 1)), (f"Nose end ({B['block']:g} wide)", (-1, 0, 0), (0, 0, 1)),
        (f"Side ({k.xlen:.1f} from nose to outer face)", (0, -1, 0), (0, 0, 1)))
fig = plt.figure(figsize=(18, 17))
g = fig.add_gridspec(5, 30, height_ratios=(3, 3, .05, 1.7, .05))
for i, (t, eye) in enumerate(ROUND):
    show(fig.add_subplot(g[i//2, 15*(i % 2):15*(i % 2) + 15]), [(b, MOVE, at)], (eye, (0, 0, 1 if eye[2] > 0 else -1)), t, zoom=1.35)
for i, (t, eye, up) in enumerate(FLAT):
    show(fig.add_subplot(g[3, 6*i:6*i + 6]), [(b, MOVE, at)], (eye, up), t, zoom=1.3)
fig.subplots_adjust(.01, 0, .99, .97, .05, .06)
fig.savefig(FIG/f"bolt-all-sides{TAG}.png", dpi=100)

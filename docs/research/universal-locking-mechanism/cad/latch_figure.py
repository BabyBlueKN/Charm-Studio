"""Pictures of the swing latch and test plate 28. Writes figures/latch.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/latch_figure.py
"""
import matplotlib.pyplot as plt

import latch as k
from figures import CUT, FIG, MOVE, STAMP as TAN, show
from latch_plate import SITES, cutter, stamp
from parts import box, put

BLUE = (.36, .61, .83)

if __name__ == "__main__":
    c, s, br, at = cutter(), stamp(), k.bridge(), (0, 0, 0)
    lv = {a: k.lever(a) for a in (0, 80)}
    hand, side = ((.35, -.6, -1.4), (0, 0, -1)), ((0, -1, 0), (0, 0, -1))
    allp = lambda a: [x for q in SITES for x in ((put(lv[a], q), MOVE, at), (put(br, q), BLUE, at))]
    half = lambda p: p.cut(box(-60, 60, -60, 0, -30, 40))
    near = lambda p: p.intersect(box(8, 40, -14, 14, -1, 13))
    views = [("A  Open: the stamp slides in and out. Seen from the handle side", [(c, CUT, at), (s, TAN, at), *allp(80)], hand),
             ("B  Shut: each nose is through the cutter's wall. Seen from the handle side", [(c, CUT, at), (s, TAN, at), *allp(0)], hand),
             ("C  Shut, cut through the middle. Seen from the side, handle up", [(half(c), CUT, at), (half(s), TAN, at), *[(half(p), col, at) for p, col, _ in allp(0)]], side),
             ("D  How it goes together: stamp, lever, glued cover. Seen from above", [(near(s), TAN, at), (put(lv[0], SITES[0]), MOVE, (0, 0, -7)), (put(br, SITES[0]), BLUE, (0, 0, -15))], hand),
             ("E  The cover from below: post, feet and click spring", [(br, BLUE, at)], ((-.35, .3, 1.3), (0, 1, 0))),
             ("F  The cutter needs only a slot in its wall. Seen from outside", [(c, CUT, at)], ((1.4, .25, -.35), (0, 0, -1)))]
    fig = plt.figure(figsize=(19, 10.5))
    for i, (name, items, view) in enumerate(views):
        show(fig.add_subplot(2, 3, i + 1), items, view, name, zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"latch.png", dpi=95)

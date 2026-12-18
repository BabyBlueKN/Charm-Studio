"""Pictures of plate 25's push bolt (lock6.py, Codex's LK-04 revision 1).

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/lock6_figure.py
"""
import matplotlib.pyplot as plt

import lock6 as k
from figures import CUT, FIG, MOVE, STAMP as TAN, show
from parts import HOME, V, box
from thumb import notch

if __name__ == "__main__":
    s, T, at = k.site(), k.K["travel"], (0, 0, 0)
    stamp = box(-8, 0, -10, 10, 0, 4).cut(notch()).translate(V(0, 0, HOME))
    iso, top = ((1.3, -.9, 1.4), (0, 0, 1)), ((0, 0, 1), (1, 0, 0))
    low = box(-20, 30, -20, 20, -1, k.Z - .05)
    views = [("The bolt", [(k.bolt(0), MOVE, at)], iso),
             ("Locked: bolt pushed in, nose in the stamp's notch", [(s, CUT, at), (stamp, TAN, at), (k.bolt(0), MOVE, at)], iso),
             ("Open: bolt pulled out", [(s, CUT, at), (stamp, TAN, at), (k.bolt(T), MOVE, at)], iso),
             ("From above, locked: the click arm (top) and the holding tooth (bottom)", [(s.intersect(low), CUT, at), (k.bolt(0).intersect(low), MOVE, at)], top),
             ("From above, open", [(s.intersect(low), CUT, at), (k.bolt(T).intersect(low), MOVE, at)], top),
             ("Putting it in: both arms spread", [(k.frame().fuse(k.arm(True, .9), k.arm(False, 1.25)).intersect(low), CUT, at), (k.bolt(T + 1).intersect(low), MOVE, at)], top)]
    fig = plt.figure(figsize=(17, 9.5))
    for i, (name, items, view) in enumerate(views):
        show(fig.add_subplot(2, 3, i + 1), items, view, name, zoom=1.25)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"lock6.png", dpi=95)

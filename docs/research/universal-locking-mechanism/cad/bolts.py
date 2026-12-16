"""The bolt (runner-up) on three whole sets, places from data/set-*.json. Checks that an open lock leaves the bore free.
Writes data/bolts.json and figures/bolts-*.png.

    <CadQuery python with matplotlib and trimesh> docs/research/universal-locking-mechanism/cad/bolts.py
"""
import json
import math

import matplotlib.pyplot as plt
import numpy as np

from figures import CUT, FIG, MOVE, STAMP, show
from parts import HERE, S, SLIDE_HOME, V, Slide, notch_tool, put, slab, vol

PRESS = ((-.5, -.9, -1.3), (0, 0, -1))


def local(pts, s):
    a, (px, py) = math.radians(s["angle"]), s["p"]
    r = [((x - px)*math.cos(a) + (y - py)*math.sin(a), -(x - px)*math.sin(a) + (y - py)*math.cos(a)) for x, y in pts]
    return [(u - .8, v) for u, v in r if abs(v) <= 6.5 and abs(u) < 12]


def fit(cut, bore, wall, sites, gaps):
    """Adds an ear with its channel at every site."""
    mods = [Slide(s["stand"], dict(clearance=g)) for s, g in zip(sites, gaps)]
    for m, s in zip(mods, sites):
        cut = cut.fuse(put(m.body(local(wall, s)), s))
    cut = cut.cut(bore)
    for m, s in zip(mods, sites):
        for c in m.cuts():
            cut = cut.cut(put(c, s))
    return mods, cut.clean()


def check(name, cut, bore, stamp, mods, sites):
    """`in_bore_open`: what cutter and open bolts leave inside the bore, over its whole height. Zero: nothing can touch a stamp."""
    shut, away = [put(m.bolt(0), s) for m, s in zip(mods, sites)], [put(m.bolt(S["travel"]), s) for m, s in zip(mods, sites)]
    home = stamp.translate(V(0, 0, SLIDE_HOME))
    r = dict(bolts=len(sites), stands=[s["stand"] for s in sites], cutter_valid_one_body=bool(cut.isValid() and len(cut.Solids()) == 1), stamp_valid_one_body=bool(stamp.isValid() and len(stamp.Solids()) == 1),
             in_bore_open_mm3=round(sum(vol(x, bore) for x in (cut, *away)), 4), in_bore_shut_mm3=round(sum(vol(x, bore) for x in shut), 2),
             shut_overlap=round(sum(vol(home, x) + vol(cut, x) for x in shut) + vol(home, cut), 4), open_overlap=round(sum(vol(cut, x) for x in away), 4),
             stamp_passing_overlap=round(max(vol(stamp.translate(V(0, 0, float(h))), x) for h in np.arange(-5, 17.01, .5) for x in (cut, *away)), 4))
    print(name, r, flush=True)
    assert r["cutter_valid_one_body"] and r["stamp_valid_one_body"], name
    return shut, away, home, r


def sets():
    res = {}
    for name in ("circle75", "goat75", "circle40"):
        d = json.loads((HERE/f"data/set-{name}.json").read_text())
        cut = slab(d["wall"], 0, 4).fuse(slab(d["lip"], 0, 2.5))
        for a, b in zip(d["taper"], d["taper"][1:]):
            cut = cut.fuse(slab(b["ring"], a["z"] - .01, b["z"]))
        bore = slab(d["bore"], -1, 20)
        stamp = slab(d["outline"], 0, 4)
        for s in d["bolts"]:
            stamp = stamp.cut(put(notch_tool(), s))
        mods, cut = fit(cut, bore, d["wall"], d["bolts"], [S["clearance"]]*9)
        shut, away, home, res[name] = check(name, cut, bore, stamp.clean(), mods, d["bolts"])
        res[name]["beyond_lip"] = [round(s["beyond"], 2) for s in d["bolts"]]
        fig = plt.figure(figsize=(15, 6))
        at = (0, 0, 0)
        show(fig.add_subplot(121), [(cut, CUT, at), *((x, MOVE, at) for x in away)], PRESS, f"{d['name']}, bolts open: nothing stands in the opening", zoom=1.25)
        show(fig.add_subplot(122), [(cut, CUT, at), *((x, MOVE, at) for x in shut), (home, STAMP, at)], PRESS, "Bolts pushed in: the stamp is held (handle not drawn)", zoom=1.25)
        fig.subplots_adjust(0, 0, 1, .95, .01)
        fig.savefig(FIG/f"bolts-{name}.png", dpi=120)
        plt.close(fig)
    (HERE/"data/bolts.json").write_text(json.dumps(res, indent=2) + "\n", newline="\n")


if __name__ == "__main__":
    sets()

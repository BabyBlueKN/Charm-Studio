"""The half-turn knob under a cover on three whole cutters from scripts/place.ts cart. Writes data/knob2-sets.json and figures/knob2-sets.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/knob2_sets.py
"""
import json

import matplotlib.pyplot as plt

import knob2 as k
from figures import CUT, FIG, MOVE, STAMP as TAN, show
from parts import HERE, HOME, V, put, slab, vol
from side_plate import GOLD
from sideslide import rim_plan
from thumb import notch


def whole(name):
    d = json.loads((HERE/f"data/set-{name}-knob2.json").read_text())
    sites = [dict(p=b["p"], angle=b["angle"], hand=b["hand"], house=k.house_plan()) for b in d["bolts"]]
    s = slab(d["wall"], 0, 17).fuse(slab(rim_plan(d["boltLip"], sites), 0, 2.5), *[put(k.body(), q) for q in sites]).cut(slab(d["bore"], -1, 18))
    stamp = slab(d["outline"], 0, 4)
    for q in sites:
        for c in k.cuts():
            s = s.cut(put(c, q))
        stamp = stamp.cut(put(notch(), q))
    return d, sites, s.clean(), stamp.clean()


if __name__ == "__main__":
    res, fig = dict(note="Calculated from the CAD, rigid. Nothing printed."), plt.figure(figsize=(17, 12))
    o, h, r = 180, 0, lambda v, n=3: round(v, n)
    for i, name in enumerate(("circle40", "heart50", "goat75")):
        d, sites, s, stamp = whole(name)
        home, bore, at = stamp.translate(V(0, 0, HOME)), slab(d["bore"], -9, 30), (0, 0, 0)
        both = lambda p, q: put(k.bolt(p), q).fuse(put(k.knob(p), q), put(k.cover(False, False), q))
        steps = [0, 45, 90, 135, 180]
        res[name] = dict(locks=len(sites), one_solid=[bool(x.isValid() and len(x.Solids()) == 1) for x in (s, stamp)],
                         moving_in_cutter_mm3=[r(max(vol(both(p, q), s) for p in steps)) for q in sites], moving_in_stamp_mm3=[r(max(vol(both(p, q), home) for p in steps)) for q in sites],
                         in_the_opening_when_open_mm3=[r(vol(both(o, q), bore)) for q in sites],
                         bolt_goes_in_mm3=[r(max(vol(put(k.bolt(h).translate(V(-x, 0, 0)), q), s) for x in (0, 3, 6))) for q in sites],
                         cover_and_knob_go_in_mm3=[r(max(vol(put(k.cover(False).fuse(k.knob(0)).translate(V(0, 0, z)), q), s) for z in (0, .5, 1, 2, 4))) for q in sites],
                         bite_in_stamp_mm3=[r(vol(put(k.bolt(h), q), slab(d["outline"], 0, 9)), 1) for q in sites],
                         stamp_lifted_0_8_mm3={w: [r(vol(put(k.bolt(h), q), stamp.translate(V(0, 0, HOME + z))), 2) for q in sites] for w, z in (("to_the_hand", -.8), ("to_the_cookie", .8))})
        print(name, json.dumps(res[name]), flush=True)
        parts = [x for q in sites for x in ((put(k.bolt(h), q), GOLD, at), (put(k.knob(h), q), MOVE, at), (put(k.cover(), q), (.35, .6, .85), at))]
        show(fig.add_subplot(2, 3, i + 1), [(s, CUT, at), *parts, (home, TAN, at)], ((.3, -.7, -1.6), (0, 0, -1)), d["name"] + ", hand's side", zoom=1.2)
        show(fig.add_subplot(2, 3, i + 4), [(s, CUT, at), *parts], ((.3, -.7, 1.6), (0, 0, 1)), "cutting side, shut", zoom=1.2)
    (HERE/"data/knob2-sets.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    fig.subplots_adjust(0, 0, 1, .95, .01, .05)
    fig.savefig(FIG/"knob2-sets.png", dpi=90)

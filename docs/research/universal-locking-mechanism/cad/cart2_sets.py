"""The second slide with a snap-in cover on three whole cutters from scripts/place.ts cart2. Writes data/cart2-sets.json and figures/cart2-sets.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/cart2_sets.py
"""
import json

import matplotlib.pyplot as plt

import cart2 as k
from figures import CUT, FIG, MOVE, STAMP as TAN, show
from parts import HERE, HOME, V, put, slab, vol
from side_plate import GOLD
from sideslide import rim_plan
from thumb import notch


def whole(name):
    d = json.loads((HERE/f"data/set-{name}-cart2.json").read_text())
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
    o, h, r = k.Y_OPEN, k.Y_SHUT, lambda v, n=3: round(v, n)
    for i, name in enumerate(("circle40", "heart50", "goat75")):
        d, sites, s, stamp = whole(name)
        home, bore, at = stamp.translate(V(0, 0, HOME)), slab(d["bore"], -9, 30), (0, 0, 0)
        both = lambda p, q: put(k.bolt(p), q).fuse(put(k.button(p), q), put(k.cover(False), q))
        steps = [o + k.STROKE*j/4 for j in range(5)]
        res[name] = dict(locks=len(sites), one_solid=[bool(x.isValid() and len(x.Solids()) == 1) for x in (s, stamp)],
                         moving_in_cutter_mm3=[r(max(vol(both(p, q), s) for p in steps)) for q in sites], moving_in_stamp_mm3=[r(max(vol(both(p, q), home) for p in steps)) for q in sites],
                         in_the_opening_when_open_mm3=[r(vol(both(o, q), bore)) for q in sites],
                         bolt_drops_in_from_above_mm3=[r(max(max(vol(put(k.dropped_in(z, 1.95), q), s) for z in (0, 2, 5)), max(vol(put(k.dropped_in(0, x), q), s) for x in (1.95, 1, 0)))) for q in sites],
                         cover_and_button_go_in_mm3=[r(max(vol(put(k.cover(False).fuse(k.button(o)).translate(k.way(z)), q), s) for z in (0, .5, 1, 2, 4))) for q in sites],
                         bite_in_stamp_mm3=[r(vol(put(k.bolt(h), q), slab(d["outline"], 0, 9)), 1) for q in sites],
                         stamp_lifted_0_8_mm3={w: [r(vol(put(k.bolt(h), q), stamp.translate(V(0, 0, HOME + z))), 2) for q in sites] for w, z in (("to_the_hand", -.8), ("to_the_cookie", .8))})
        print(name, json.dumps(res[name]), flush=True)
        parts = [x for q in sites for x in ((put(k.bolt(h), q), GOLD, at), (put(k.button(h), q), MOVE, at), (put(k.cover(), q), (.35, .6, .85), at))]
        show(fig.add_subplot(2, 3, i + 1), [(s, CUT, at), *parts, (home, TAN, at)], ((.3, -.7, -1.6), (0, 0, -1)), d["name"] + ", hand's side", zoom=1.2)
        show(fig.add_subplot(2, 3, i + 4), [(s, CUT, at), *parts], ((.3, -.7, 1.6), (0, 0, 1)), "cutting side, shut", zoom=1.2)
    (HERE/"data/cart2-sets.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    fig.subplots_adjust(0, 0, 1, .95, .01, .05)
    fig.savefig(FIG/"cart2-sets.png", dpi=90)

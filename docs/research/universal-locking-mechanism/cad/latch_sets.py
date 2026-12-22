"""The swing latch on three whole cutters (latch-sites.json, set-*.json). Writes data/latch-sets.json and figures/latch-sets.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/latch_sets.py
"""
import json

import cadquery as cq
import matplotlib.pyplot as plt

import latch as k
from figures import CUT, FIG, MOVE, STAMP as TAN, show
from parts import HERE, V, put, slab, vol

BLUE = (.36, .61, .83)


def whole(name):
    d, sites = json.loads((HERE/f"data/set-{name}.json").read_text()), json.loads((HERE/"data/latch-sites.json").read_text())[name]
    on = lambda s, q: put(s.translate(V(-q["back"], 0, 0)), q)
    cut = slab(d["wall"], 0, 4)
    zs = [(t["z"], t["ring"]) for t in d["taper"]]
    for (z0, r0), (z1, _) in zip(zs, zs[1:]):           # steps a little outside the real taper
        cut = cut.fuse(slab(r0, z0, z1))
    cut = cut.fuse(slab(d["lip"], 0, 2.5)).cut(slab(d["bore"], -1, 18), *[on(k.window(), q) for q in sites])
    grip = cq.Solid.makeCylinder(7.5, 12, V(*d["balance"], -5))
    stamp = slab(d["outline"], k.H, k.H + 4).fuse(grip).cut(*[on(c, q) for q in sites for c in k.seats()])
    return d, sites, on, cut, stamp


if __name__ == "__main__":
    res, fig = dict(note="Calculated from the CAD, rigid. Nothing printed."), plt.figure(figsize=(17, 12))
    br, turns = k.bridge(), (0, 20, 40, 60, 80)
    lv = {a: k.lever(a) for a in turns}
    for i, (name, label) in enumerate((("circle40", "A  Round 40 mm"), ("heart50", "B  Heart 50 mm"), ("goat75", "C  Goat 75 mm"))):
        d, sites, on, cut, stamp = whole(name)
        bore, r = slab(d["bore"], -40, 40), lambda v: round(v, 3)
        res[name] = dict(one_solid=[bool(x.isValid() and len(x.Solids()) == 1) for x in (cut, stamp)],
                         lever_in_cutter_mm3=[r(max(vol(on(lv[a], q), cut) for a in turns)) for q in sites],
                         lever_and_cover_in_stamp_or_handle_mm3=[r(max([vol(on(lv[a], q), stamp) for a in turns] + [vol(on(br, q), stamp)])) for q in sites],
                         past_the_opening_when_open_mm3=[r(on(lv[80], q).cut(bore).Volume() + on(br, q).cut(bore).Volume()) for q in sites],
                         shut_stamp_moved_1_mm3={w: [r(vol(on(lv[0], q).translate(V(0, 0, z)), cut)) for q in sites] for w, z in (("to_the_hand", -1), ("to_the_cookie", 1))})
        print(name, json.dumps(res[name]), flush=True)
        at = (0, 0, 0)
        for j, (a, w) in enumerate(((80, "open"), (0, "shut"))):
            items = [(cut, CUT, at), (stamp, TAN, at)] + [x for q in sites for x in ((on(lv[a], q), MOVE, at), (on(br, q), BLUE, at))]
            show(fig.add_subplot(2, 3, i + 1 + 3*j), items, ((.35, -.6, -1.5), (0, 0, -1)), f"{label}, {w}, seen from the handle side", zoom=1.2)
    (HERE/"data/latch-sets.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    fig.subplots_adjust(0, 0, 1, .95, .01, .05)
    fig.savefig(FIG/"latch-sets.png", dpi=90)

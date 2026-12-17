"""The turn button on three whole cutters from scripts/place.ts turn. Writes data/turn-sets.json and figures/turn-sets.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/turn_sets.py
"""
import json

import matplotlib.pyplot as plt

import turnbutton as t
from figures import CUT, FIG, MOVE, STAMP as TAN, show
from parts import HERE, HOME, V, put, slab, vol


def whole(name):
    d = json.loads((HERE/f"data/set-{name}-turn.json").read_text())
    sites = [dict(p=b["p"], angle=b["angle"], hand=b["hand"]) for b in d["bolts"]]
    s = slab(d["wall"], 0, 17).fuse(slab(d["boltLip"], 0, 2.5), *[put(slab(t.ear_plan(), 0, 2.5), q) for q in sites])
    s = s.cut(slab(d["bore"], -1, 18))
    stamp = slab(d["outline"], 0, 4)
    for q in sites:
        for c in t.cuts() + t.dimples():
            s = s.cut(put(c, q))
        stamp = stamp.cut(put(t.notch(), q))
    return d, sites, s.clean(), stamp.clean()


if __name__ == "__main__":
    res, fig = dict(note="Calculated from the CAD, rigid. Nothing printed."), plt.figure(figsize=(17, 6))
    for i, name in enumerate(("circle40", "heart50", "goat75")):
        d, sites, s, stamp = whole(name)
        home, bore, at = stamp.translate(V(0, 0, HOME)), slab(d["bore"], -9, 30), (0, 0, 0)
        b = lambda a, q, dot=0: put(t.button(a, dot=dot), q)
        turns = range(-45, 91, 15)
        res[name] = dict(buttons=len(sites), one_solid=[bool(x.isValid() and len(x.Solids()) == 1) for x in (s, stamp)],
                         turning_in_cutter_mm3=[round(max(vol(b(a, q), s) for a in turns), 3) for q in sites], way_in_mm3=[round(vol(b(-45, q), s), 3) for q in sites],
                         turning_in_stamp_mm3=[round(max(vol(b(a, q), home) for a in turns if a >= 0), 3) for q in sites], in_the_opening_when_open_mm3=[round(vol(b(90, q), bore), 3) for q in sites],
                         past_open_10_deg_mm3=[round(vol(b(100, q), s), 2) for q in sites], past_shut_10_deg_mm3=[round(vol(b(-10, q), home), 2) for q in sites], pulled_out_1_when_open_mm3=[round(vol(put(t.button(90, dot=0).translate(V(1, 0, 0)), q), s), 2) for q in sites],
                         bite_in_stamp_mm3=[round(vol(b(0, q), slab(d["outline"], 0, 9)), 1) for q in sites], stamp_lifted_mm3={w: [round(vol(b(0, q), stamp.translate(V(0, 0, HOME + z))), 2) for q in sites] for w, z in (("to_the_hand", -.6), ("to_the_cookie", .6))})
        print(name, res[name], flush=True)
        show(fig.add_subplot(1, 3, i + 1), [(s, CUT, at), *((b(0, q, .25), MOVE, at) for q in sites), (home, TAN, at)], ((.3, -.7, -1.6), (0, 0, -1)), d["name"], zoom=1.2)
    (HERE/"data/turn-sets.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    fig.subplots_adjust(0, 0, 1, .94, .01)
    fig.savefig(FIG/"turn-sets.png", dpi=100)

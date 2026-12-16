"""The new lever lock on whole cutters, at the places the program itself picks for the present lock (`locks` in data/set-*.json).
Is the cutter's opening completely free with the levers open? Writes data/lever-sets.json and figures/lever-*.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/lever_sets.py
"""
import json

import matplotlib.pyplot as plt
import numpy as np

from bolts import PRESS
from figures import CUT, FIG, MOVE, STAMP, show
from jaw import BLUE, L, jaw, keyhole, lever, seat, turned
from parts import HERE, V, slab, vol

BACK = -L.P.stampRearZ          # the stamp's back below the pressing face when shut, 1.95


def put(s, at, z=0.):
    """From the lock's frame (Z to the hand) to the cutter's as printed (Z to the dough), at one lock place."""
    s = s.translate(V(-L.P.stampEdgeX, 0, 0)).rotate(L.O, L.X, 180)
    return s.rotate(L.O, V(0, 0, 1), at["angleDeg"]).translate(V(at["x"], at["y"], z))


def cutter(d):
    cut = slab(d["wall"], 0, 4).fuse(slab(d["lip"], 0, 2.5))
    for a, b in zip(d["taper"], d["taper"][1:]):
        cut = cut.fuse(slab(b["ring"], a["z"] - .01, b["z"]))
    bore = slab(d["bore"], -1, 20)
    for s in d["locks"]:
        # the ear's plan, flat and 3.00 thick as in the program; the wall behind it stays
        under = L.ear().translate(V(0, 0, -L.P.ear.thickness))
        cut = cut.fuse(put(L.ear(), s)).cut(put(under, s).cut(slab(d["wall"], -1, 20)))
    cut = cut.fuse(slab(d["wall"], 0, 4)).cut(bore)
    for s in d["locks"]:
        cut = cut.cut(put(keyhole(), s)).cut(put(L.cyl(L.P.ear.parkingHole, -5, 1, *L.polar(L.P.dimpleRadius, 90)), s))
    return cut.clean(), bore


def main():
    res = {}
    lev, j = lever(), jaw()
    no_bump = lev.cut(L.box(L.DIMPLE - 2.5, L.DIMPLE + 2.5, -3, 3, -5, L.P.lever.underside - .01)).clean()
    for name in ("circle75", "goat75", "heart50"):
        d = json.loads((HERE/f"data/set-{name}.json").read_text())
        at = d["locks"]
        cut, bore = cutter(d)
        stamp = slab(d["outline"], BACK, BACK + 4)
        for s in at:
            stamp = stamp.cut(put(seat(), s))
        stamp, jaws = stamp.clean(), [put(j, s) for s in at]
        shut, away = [put(lev, s) for s in at], [put(turned(lev, 90), s) for s in at]
        tall = slab(d["bore"], -20, 20)
        r = dict(locks=len(at), cutter_one_valid_body=bool(cut.isValid() and len(cut.Solids()) == 1), stamp_one_valid_body=bool(stamp.isValid() and len(stamp.Solids()) == 1),
                 in_opening_when_open_mm3=round(sum(vol(x, tall) for x in (cut, *away)), 4),
                 jaws_outside_opening_mm3=round(sum(x.Volume() - vol(x, tall) for x in jaws), 4),
                 shut_overlap_mm3=round(sum(vol(a, b) for a in shut for b in (cut, stamp, *jaws)), 4), open_overlap_mm3=round(sum(vol(a, cut) for a in away), 4),
                 swing_0_to_225_in_cutter_mm3=round(max(vol(put(turned(no_bump, a), s), cut) for s in at for a in range(0, 226, 15)), 4),
                 lift_out_at_225_mm3=round(max(vol(put(turned(lev, 225, float(h)), s), cut) for s in at for h in (0, 1, 2, 3, 4, 6, 9)), 4),
                 stamp_passing_overlap_mm3=round(max(vol(m.translate(V(0, 0, float(h))), x) for h in np.arange(-12, 13.01, 1) for m in (stamp, *jaws) for x in (cut, *away)), 4))
        res[name] = r
        print(name, r, flush=True)
        fig, o = plt.figure(figsize=(15, 6)), (0, 0, 0)
        show(fig.add_subplot(121), [(cut, CUT, o), *((x, MOVE, o) for x in away)], PRESS, f"{d['name']}, levers open: the opening is free", zoom=1.25)
        show(fig.add_subplot(122), [(cut, CUT, o), (stamp, STAMP, o), *((x, BLUE, o) for x in jaws), *((x, MOVE, o) for x in shut)], PRESS, "Levers shut: the stamp is held (handle not drawn)", zoom=1.25)
        fig.subplots_adjust(0, 0, 1, .95, .01)
        fig.savefig(FIG/f"lever-{name}.png", dpi=120)
        plt.close(fig)
    (HERE/"data/lever-sets.json").write_text(json.dumps(res, indent=2) + "\n", newline="\n")


if __name__ == "__main__":
    main()

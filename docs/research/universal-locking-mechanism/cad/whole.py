"""Three whole sets with the click: places from data/set-*.json (scripts/place.ts), solids checked, the stamp moved through.
Writes data/whole.json and figures/whole-*.png. The artwork is left out; the stamp carries a plain raised area instead.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/whole.py
"""
import json
import math

import matplotlib.pyplot as plt
import numpy as np

from figures import CUT, FIG, MOVE, STAMP, show
from parts import C, GAP, HERE, HOME, K, T0, T1, V, WALL, Click, notch_tool, put, slab, vol
from check_parts import needed

result = {}
for name in ("circle75", "goat75", "circle40"):
    d = json.loads((HERE/f"data/set-{name}.json").read_text())
    cut = slab(d["wall"], 0, 4).fuse(slab(d["lip"], 0, 2.5))
    steps = [t for t in d["taper"]]
    for a, b in zip(steps, steps[1:]):
        cut = cut.fuse(slab(b["ring"], a["z"] - .01, b["z"]))
    bore = slab(d["bore"], -1, 20)
    tools, fingers, notches = [], [], []
    for s in d["sites"]:
        m, (px, py), a = Click(s["stand"], s["tilt"]), s["p"], math.radians(s["angle"])
        near = []
        for x, y in d["wall"]:
            u, v = (x - px)*math.cos(a) + (y - py)*math.sin(a), (-(x - px)*math.sin(a) + (y - py)*math.cos(a))*s["hand"]
            if T0 <= v <= T1 and abs(u) < 9:
                near.append((u - .8, v))
        cut = cut.fuse(put(m.body(near), s))
        tools += [put(c, s) for c in m.cuts()]
        fingers.append((m, s))
        notches.append(put(notch_tool(), s))
    cut = cut.cut(bore)
    for t in tools:
        cut = cut.cut(t)
    cut = cut.clean()
    rest = [put(m.finger(), s) for m, s in fingers]
    whole = cut
    for f in rest:
        whole = whole.fuse(f)
    whole = whole.clean()
    stamp = slab(d["outline"], 0, 4)
    for n in notches:
        stamp = stamp.cut(n)
    stamp = stamp.clean()
    assert whole.isValid() and len(whole.Solids()) == 1 and stamp.isValid() and len(stamp.Solids()) == 1, name
    worst = [0., 0.]
    cache = {}
    for h in np.arange(-5, 14.01, .25):
        q = needed(float(h), C["reach"])
        q = round(math.ceil((q + (C["nubWidth"]/2*1.5*q/C["armLength"] + .14 if q else 0))*20)/20, 2)
        if q not in cache:
            cache[q] = [put(m.finger(q), s) for m, s in fingers]
        moved = stamp.translate(V(0, 0, float(h)))
        worst[0] = max(worst[0], vol(moved, cut))
        worst[1] = max(worst[1], *(vol(moved, f) for f in cache[q]))
    xy = whole.BoundingBox()
    result[name] = dict(sites=len(d["sites"]), leans=[s["tilt"] for s in d["sites"]], standoffs=[round(s["stand"], 2) for s in d["sites"]], beyond_lip=[round(s["beyond"], 2) for s in d["sites"]],
                        cutter_valid_one_body=True, stamp_valid_one_body=True, at_home_overlap=round(sum(vol(stamp.translate(V(0, 0, HOME)), x) for x in (cut, *rest)), 4),
                        stamp_hits_cutter=round(worst[0], 4), stamp_hits_moved_fingers=round(worst[1], 4), drawn_spring_travel_max=max(cache), size_mm=[round(xy.xlen, 1), round(xy.ylen, 1), round(xy.zlen, 1)],
                        added_plastic_mm3=None)
    print(name, result[name], flush=True)
    fig = plt.figure(figsize=(15, 6))
    show(fig.add_subplot(121), [(cut, CUT, (0, 0, 0)), *((f, MOVE, (0, 0, 0)) for f in rest)], ((-.5, -.9, -1.3), (0, 0, -1)), f"Cutter for {d['name']}, pressing side. The three springs are part of it", zoom=1.3)
    show(fig.add_subplot(122), [(cut, CUT, (0, 0, 0)), *((f, MOVE, (0, 0, 0)) for f in rest), (stamp, STAMP, (0, 0, HOME))], ((-.5, -.9, -1.3), (0, 0, -1)), "With its stamp clicked in (handle not drawn)", zoom=1.3)
    fig.subplots_adjust(0, 0, 1, .95, .01)
    fig.savefig(FIG/f"whole-{name}.png", dpi=120)
    plt.close(fig)
for r in result.values():
    r.pop("added_plastic_mm3")
(HERE/"data/whole.json").write_text(json.dumps(result, indent=2) + "\n", newline="\n")

"""Checks of the rocker (rocker.py) on the round test cutter, on a 75 mm circle and on a straight edge. Writes data/rocker.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/rocker_check.py
"""
import json
import math

import numpy as np

import rocker as r
from parts import GAP, HERE, HOME, V, WALL, vol
from thumb import notch

K = r.K


def piece(k, wall=17.0):
    """Part of a cutter with its rim, wide enough for one rocker."""
    R, a, b = k.R, k.start - 8/k.rp, k.end + 8/k.rp
    s = k.sector(R + GAP, R + WALL, a, b, 0, wall).fuse(k.sector(R + GAP, R + WALL + K["rim"], a, b, 0, 2.5), k.ear())
    for c in k.cuts():
        s = s.cut(c)
    return s.fuse(k.bumps()).clean()


def turned(s, k, t):
    return s.rotate(V(*k.pivot, 0), V(*k.pivot, 1), t)


def check(R):
    k = r.Rocker(R)
    c, s, p = piece(k), k.rocker(), k.pin()
    cut = c.cut(k.bumps().translate(V(0, 0, .001)))          # without the bump, which presses on purpose
    stamp = k.sector(R - 12, R, -14/k.rp, 14/k.rp, 0, 4).cut(notch().translate(V(R, 0, 0))).translate(V(0, 0, HOME))
    bore = k.sector(R - 20, R + GAP, k.start - 6/k.rp, k.end + 6/k.rp, -5, 25)
    ts = np.linspace(0, k.turn, 7)
    far = lambda t: max(math.hypot(v.X, v.Y) for v in turned(s, k, t).Vertices()) - R
    return dict(turn_deg=round(float(k.turn), 1), one_solid=[bool(x.isValid() and len(x.Solids()) == 1) for x in (c, s, p)],
                rocker_in_cutter_mm3=[round(vol(turned(s, k, t), cut), 3) for t in ts], rocker_on_bump_mm3=[round(vol(turned(s, k, t), k.bumps()), 3) for t in ts],
                pin_in_cutter_mm3=round(max(vol(turned(p, k, t), c) for t in ts), 3), pin_in_rocker_mm3=round(vol(p, s), 3),
                rocker_in_stamp_mm3=round(max(vol(turned(s, k, t), stamp) for t in ts), 3), in_the_opening_when_open_mm3=round(vol(turned(s, k, k.turn), bore), 3),
                held_by_the_pin_mm3=dict(rocker_pulled_off=round(vol(s.translate(V(0, 0, 1.5)), p), 2), pin_pulled_out=round(vol(p.translate(V(0, 0, -.6)), s), 2)),
                past_open_2_deg_mm3=round(vol(turned(s, k, k.turn + 2.5), cut), 3), past_shut_2_deg_mm3=round(vol(turned(s, k, -2.5), cut), 3),
                sticks_out_from_the_stamp_edge_mm=dict(rim=WALL + K["rim"], ear=K["edge"], shut=round(far(0), 2), open=round(far(k.turn), 2)), length_along_the_rim_mm=round((k.end - k.start)*k.rp + 9, 1))


if __name__ == "__main__":
    res = dict(note="Calculated from the CAD, rigid. Nothing printed.", click={f"{b}": r.click(b) for b in (.4, .5, .6)}, pin_strain_once_pct=r.pin_strain())
    print(res, flush=True)
    for name, R in (("test_ring_45", 22.5), ("circle_75", 37.5), ("straight_edge", 2000)):
        res[name] = check(R)
        print(name, res[name], flush=True)
    (HERE/"data/rocker.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")

"""Checks of the two backup locks on a straight piece of cutter. Writes data/backups.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/backup_check.py
"""
import json
import math

import swinghook as w
from parts import GAP, HERE, HOME, V, WALL, box, slab, vol
from sideslide import rim_plan

STAMP = box(-14, 0, -18, 18, 0, 4).cut(w.notch()).translate(V(0, 0, HOME))
BORE = box(-20, GAP, -30, 30, -9, 30)
R3 = lambda v, n=3: round(v, n)


def edge(height=17.0):
    s = box(GAP, WALL, -18, 24, 0, height).fuse(box(GAP, WALL + 5, -18, 24, 0, 2.5), w.body())
    for c in w.cuts() + w.dimples():
        s = s.cut(c)
    return s.clean()


if __name__ == "__main__":
    c, one = edge(), lambda s: bool(s.isValid() and len(s.Solids()) == 1)
    free, q = lambda a: w.hook(a, dot=0), math.radians(w.T["slotDeg"])
    off = lambda s, d: s.translate(V(d*math.cos(q), d*math.sin(q), 0))
    mv = lambda s, d, n: s.translate(V(*[n*x for x in d]))
    res = dict(note="Calculated from the CAD, rigid. Nothing printed. 0 degrees is shut, 90 open, -45 the way in.", one_solid=[one(c), one(w.hook())],
               turning_mm3={a: R3(vol(free(a), c)) for a in range(-45, 91, 15)}, dot_mm3={a: R3(vol(w.hook(a), c)) for a in (0, 15, 45, 75, 90)},
               way_in_mm3=[R3(vol(off(free(-45), d), c)) for d in range(0, 13, 2)], in_the_opening_when_open_mm3=R3(vol(w.hook(90), BORE)), in_stamp_mm3=R3(max(vol(w.hook(a), STAMP) for a in range(0, 91, 10))),
               pulled_mm3={a: dict(along_the_slot_1=R3(vol(off(free(a), 1), c), 2), straight_out_1=R3(vol(mv(free(a), (1, 0, 0), 1), c), 2), to_the_blade_0_5=R3(vol(mv(free(a), (0, 0, 1), .5), c), 2), tab_end_tilted_up_6_deg=R3(vol(free(a).rotate(V(w.C, 0, 1.4), V(w.C + math.sin(math.radians(a)), math.cos(math.radians(a)), 1.4), 6), c), 2)) for a in (0, 30, 60, 90)},
               past_open_mm3={a - 90: R3(vol(free(a), c), 2) for a in (95, 100, 110)}, past_shut_with_a_stamp_mm3={-a: R3(vol(free(a), STAMP), 2) for a in (-10, -20, -45)},
               stamp_lifted_0_8_mm3=[R3(vol(free(0), STAMP.translate(V(0, 0, z))), 2) for z in (-.8, .8)])
    print(json.dumps(res))
    (HERE/"data/backups.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")

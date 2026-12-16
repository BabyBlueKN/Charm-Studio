"""Plastic each finalist adds, from the CAD, per site on a straight edge, and the loose parts of the present lock. Writes data/volumes.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/volumes.py
"""
import json
import sys

from check_parts import Edge, cutter, stamp
from parts import GAP, HERE, T0, T1, WALL, Click, Insert, Slide

sys.path.insert(0, str(HERE.parents[2]/"packages/kernel/research/duolock"))
import lock

RHO, E = 1.21, Edge(0)
plain, bore = cutter(E).Volume(), E.band(-14, GAP, -1, 18)
out = dict(note="Calculated from the CAD at 100 % fill and 1.21 g/cm3 (published density).", per_site={})
for name, m, span in (("click", Click(WALL, 0), (T0, T1)), ("insert", Insert(WALL, 0), (-7, 18)), ("slide", Slide(), (-6.5, 6.5))):
    b = cutter(E).fuse(m.body(E.wall_pts(*span))).cut(bore)
    for c in m.cuts():
        b = b.cut(c)
    own = m.finger() if name == "click" else m.part() if name == "insert" else m.bolt()
    if name == "click":
        b = b.fuse(own)
    out["per_site"][name] = dict(cutter_change_g=round((b.clean().Volume() - plain)*RHO/1000, 3), loose_part_g=0 if name == "click" else round(own.Volume()*RHO/1000, 3))
p = lock.printed()
per_set = dict(lever=2, receiver=2, pinHalf=4, clip=2)
out["duolock_loose_parts_per_set_g"] = round(sum(p[k].Volume()*n for k, n in per_set.items())*RHO/1000, 2)
out["duolock_parts_per_set"] = sum(per_set.values())
out["notch_mm3"] = round(stamp(E, False).Volume() - stamp(E).Volume(), 2)
out["duolock_groove_mm3"] = round(lock.stamp(True).Volume() - lock.stamp().Volume(), 1)
(HERE/"data/volumes.json").write_text(json.dumps(out, indent=2) + "\n", newline="\n")
print(json.dumps(out, indent=1))

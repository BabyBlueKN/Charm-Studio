"""Compile and audit the flat glue-on handle V7.1F: writes v71FlatHandle.json and docs/research/v7/flat-audit.json.
A released handle file is never rewritten: with one present, only the audit runs."""
import json
from io import BytesIO

import cadquery as cq
from wedge import P, ROOT, handle_flat, handle_use

part, full = handle_flat(), handle_use()
assert part.isValid() and len(part.Solids()) == 1
a, b = part.BoundingBox(), full.BoundingBox()
foot = [f for f in part.Faces() if abs(f.Center().z) < 1e-6 and abs(f.normalAt().z) > 0.999]
above = full.intersect(cq.Solid.makeCylinder(20, 40, cq.Vector(0, 0, 0)))
audit = dict(revision="V7.1F", valid=True, bottom_z=round(a.zmin, 4), height_mm=round(a.zlen, 4),
             top_above_stamp_mm=round(a.zmax, 4), recessed_top_above_stamp_mm=round(b.zmax, 4),
             base_diameter_mm=round(max(a.xlen, a.ylen), 4), glue_area_mm2=round(sum(f.Area() for f in foot), 2),
             volume_mm3=round(part.Volume(), 2),
             difference_from_recessed_above_stamp_mm3=round(part.cut(above).Volume() + above.cut(part).Volume(), 6),
             note="CAD only. Not printed, not tested.")
assert len(foot) == 1 and abs(audit["bottom_z"]) < 1e-6 and audit["top_above_stamp_mm"] == audit["recessed_top_above_stamp_mm"]
assert audit["difference_from_recessed_above_stamp_mm3"] < 1e-3
(ROOT/"docs/research/v7/flat-audit.json").write_text(json.dumps(audit, indent=2) + "\n", newline="\n")
print(json.dumps(audit, indent=2))
target = ROOT/"packages/kernel/src/occt/v71FlatHandle.json"
if not target.exists():
    data = BytesIO()
    part.Solids()[0].exportBrep(data)
    target.write_text(json.dumps(dict(revision="V7.1F", handle=data.getvalue().decode("ascii")), indent=2) + "\n", newline="\n")

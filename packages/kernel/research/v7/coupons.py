"""V7 WedgeLock coupon files: one PETG handle and three small PLA receivers (nominal, tight, loose).
Writes STL and STEP to docs/research/v7/coupons/. Geometry only: not sliced in Bambu Studio, not printed.

Receivers are Ø23 discs (the Ø19 clear area plus 2 mm), 4.00 thick like a deboss backing, in print
orientation: rear face (recess mouth) on the bed at z = 0. The tight and loose receivers move only the
tab underside (and so the ramps) by -/+0.10 mm, which reproduces the model's e = -0.10 / +0.10 print
errors against the same handle. Rim notches identify them: 1 loose, 2 nominal, 3 tight.
"""
import json, math
from types import SimpleNamespace

import cadquery as cq
from wedge import P, ROOT, clamp, handle, recess

OUT = ROOT/"docs/research/v7/coupons"
OUT.mkdir(parents=True, exist_ok=True)
DIA = 23.0


def receiver(shift, notches):
    p = SimpleNamespace(**{**vars(P), "tabUnder": P.tabUnder + shift})
    disc = cq.Solid.makeCylinder(DIA/2, p.back, cq.Vector(0, 0, -p.back)).cut(recess(p)).clean()
    for k in range(notches):  # 0.8 wide, 0.6 deep vertical notches, grouped at 180 degrees (opposite the +X horizontal-lock side)
        a = math.radians(180 + (k - (notches - 1)/2)*12)
        cut = cq.Solid.makeBox(1.2, 0.8, p.back + 1, cq.Vector(-0.6, -0.4, -p.back - 0.5))
        cut = cut.rotate(cq.Vector(), cq.Vector(0, 0, 1), math.degrees(a)).translate((math.cos(a)*(DIA/2 + 0.0), math.sin(a)*(DIA/2), 0))
        disc = disc.cut(cut)
    part = disc.clean().rotate(cq.Vector(), cq.Vector(1, 0, 0), 180)  # mouth on the bed, z 0..4
    assert part.isValid() and len(part.Solids()) == 1
    return part


def save(part, name):
    cq.exporters.export(part, str(OUT/f"{name}.stl"), tolerance=0.005, angularTolerance=0.05)
    cq.exporters.export(part, str(OUT/f"{name}.step"))
    bb = part.BoundingBox()
    return dict(file=name, volume_mm3=round(part.Volume(), 2), size_mm=[round(bb.xlen, 2), round(bb.ylen, 2), round(bb.zlen, 2)])


report = {"revision": P.revision, "note": "Geometry only. Not sliced in Bambu Studio, not printed.", "parts": []}
h = handle(P)
assert h.isValid() and len(h.Solids()) == 1
report["parts"].append({**save(h, "V7_handle_PETG"), "material": "PETG", "grams_est": round(h.Volume()*1.27e-3, 2)})
for name, shift, notches, e in [("nominal", 0.0, 2, 0.0), ("tight", -0.10, 3, -0.10), ("loose", +0.10, 1, 0.10)]:
    r = receiver(shift, notches)
    report["parts"].append({**save(r, f"V7_receiver_{name}_PLA"), "material": "PLA", "grams_est": round(r.Volume()*1.24e-3, 2),
                            "tab_underside_shift_mm": shift, "rim_notches": notches,
                            "clamp_at_stop_N_est": round(clamp(45, e)[0], 1)})
(OUT/"coupons.json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report, indent=2))

"""Audit WedgeLock CAD and write docs/research/v7/wedge-audit.json (V7) or wedge-audit-v7.1.json (WEDGE=v7.1). Run after every change."""
import json, math

import cadquery as cq

from wedge import NAME, P, ROOT, LUGS, RAMPS, handle, handle_use, recess, stamp, tool, turned, clamp

s, h, r = stamp(), handle_use(), recess()
layer = lambda z: abs((z - 0.20)/0.16 - round((z - 0.20)/0.16)) < 1e-6   # A1 PETG: 0.20 first, then 0.16
rb = r.intersect(cq.Solid.makeCylinder(P.coupon/2, P.back, cq.Vector(0, 0, -P.back))).BoundingBox()  # removed material only
over = {a: turned(h, a).intersect(s) for a in (45, 30, 15, 0, 90)}
lock = over[0]
lb = lock.BoundingBox() if lock.Volume() > 0 else None
hb = handle().BoundingBox()
audit = dict(
    revision=P.revision,
    stamp_valid=s.isValid(), handle_valid=h.isValid(), handle_solids=len(handle().Solids()),
    recess_max_diameter_mm=round(max(rb.xlen, rb.ylen), 4), recess_depth_mm=round(rb.zlen, 4),
    web_under_recess_mm=round(P.back - P.depth, 3),
    floor_gap_mm=round(P.lugBottom + P.depth, 3),
    rib_clearance_at_window_mm=round(P.tabUnder - (P.lugTop + P.rib), 3),
    stub_radial_clearance_mm=round(P.coneIn - P.stub, 3), lug_wall_clearance_mm=round(P.radius - P.lugOut, 3),
    overlap_mm3_by_handle_angle={str(a): round(v.Volume(), 4) for a, v in over.items()},
    lock_overlap_only_on_ribs=bool(lb and lb.zmin >= P.lugTop - 1e-3 - 0.05),
    handle_frame_mm=dict(height=round(hb.zlen, 3), width=round(max(hb.xlen, hb.ylen), 3),
                         lug_top=round(P.lugTop - P.lugBottom, 3), rib_top=round(P.lugTop + P.rib - P.lugBottom, 3),
                         seat_plane=round(-P.lugBottom, 3)),
    lug_and_rib_faces_on_layer_boundaries=layer(P.lugTop - P.lugBottom) and layer(P.lugTop + P.rib - P.lugBottom),
    handle_volume_mm3=round(handle().Volume(), 2),
    clamp_estimate_N={k: {str(f): round(clamp(f, e)[0], 1) for f in (0, 15, 30, 40, 45)} | {"rib_bottomed": clamp(45, e)[1]}
                      for k, e in (("tight_-0.10", -0.10), ("nominal", 0.0), ("loose_+0.15", 0.15))},
    ramp_slope_deg=round(math.degrees(math.atan(P.ramp/(math.radians(abs(RAMPS[0][0] - RAMPS[0][1]))*0.5*(P.coneIn + P.radius)))), 2),
    note="CAD and hand estimates only. Not sliced in Bambu Studio, not printed, not tested.",
)
assert audit["stamp_valid"] and audit["handle_valid"] and audit["handle_solids"] == 1
assert audit["recess_max_diameter_mm"] <= 15.0 + 1e-6 and audit["recess_depth_mm"] <= 2.5 + 1e-6
assert audit["web_under_recess_mm"] >= 1.5 and audit["floor_gap_mm"] >= 0.3
assert audit["overlap_mm3_by_handle_angle"]["45"] == 0  # drops in without force
assert NAME != "v7" or audit["overlap_mm3_by_handle_angle"]["30"] == 0  # V7.1 bites earlier in the turn
assert audit["lock_overlap_only_on_ribs"] and audit["lug_and_rib_faces_on_layer_boundaries"]
c = audit["clamp_estimate_N"]["nominal"]
assert c["0"] <= c["15"] <= c["30"] <= c["40"] <= c["45"] and c["45"] > 0
out = ROOT/("docs/research/v7/wedge-audit.json" if NAME == "v7" else f"docs/research/v7/wedge-audit-{NAME}.json")
out.write_text(json.dumps(audit, indent=2) + "\n")
print(json.dumps(audit, indent=2))

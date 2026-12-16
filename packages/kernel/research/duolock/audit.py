"""Audit the DuoLock CAD: parts, assembled interference, a 0.25 degree lever sweep and clearances.
Writes docs/research/duolock/audit.json. Rigid nominal CAD only: nothing here has been printed or assembled."""
import json
import math

import cadquery as cq
from lock import (O, P, PIVOT, ROOT, X, box, clip, cyl, dimple, half, lever, lever_body, polar,
                  printed, receiver, rim, rod, stamp, tool, turned)

V = cq.Vector
vol = lambda a, b: round(a.intersect(b).Volume(), 6)
gap = lambda a, b: round(a.distance(b), 4)
size = lambda s: [round(v, 4) for v in (s.BoundingBox().xlen, s.BoundingBox().ylen, s.BoundingBox().zlen)]

parts, prints = {}, printed()
for name, s in {**prints, "grooveTool": tool()}.items():
    assert s.isValid() and len(s.Solids()) == 1, name
    parts[name] = dict(valid=True, bodies=1, volume_mm3=round(s.Volume(), 4), size_mm=size(s), bed_z_mm=round(s.BoundingBox().zmin, 6) + 0.0)
    if name != "grooveTool":
        # Faces on the bed: the area each part stands on in its printing pose.
        parts[name]["bed_contact_mm2"] = round(sum(f.Area() for f in s.Faces() if f.geomType() == "PLANE" and abs(f.Center().z) < 1e-6 and abs(f.normalAt().z) > 0.999), 3)
        assert abs(parts[name]["bed_z_mm"]) < 1e-5 and parts[name]["bed_contact_mm2"] > 5, name

L, B, D = lever(), lever_body(), dimple()
R, C, S = receiver(), rim(), stamp()
PA, PB, K = half(1), half(-1), clip()
for s in (R, C, S, PA, PB, K):
    assert s.isValid() and len(s.Solids()) == 1

fixed = {"receiver": R, "cutter": C, "stamp": S, "pin_half_a": PA, "pin_half_b": PB, "clip": K}
names = list(fixed)
static = {f"{a} / {b}": vol(fixed[a], fixed[b]) for i, a in enumerate(names) for b in names[i + 1:]}


def pose(deg):
    b, d, hits = turned(B, deg), turned(D, deg), {}
    for n, s in fixed.items():
        v = vol(b, s)
        if v > 1e-6:
            hits[f"lever body / {n}"] = v
        if n not in ("receiver", "cutter") and (v := vol(d, s)) > 1e-6:
            hits[f"dimple / {n}"] = v
    return hits, vol(d, R), vol(d, C)


step, n = 0.25, 361
unintended, receiver_cam, lip_cam = {}, [], []
for i in range(n):
    u, r, c = pose(i*step)
    if u:
        unintended[str(i*step)] = u
    receiver_cam.append(r)
    lip_cam.append(c)
on = lambda a: [k*step for k, v in enumerate(a) if v > 1e-6]
span = lambda a: [on(a)[0], on(a)[-1]] if on(a) else None
locked, parked = pose(0), pose(90)

# How far the lever tip must rise to pass each crest (rigid, nominal), and the same for a receiver without its channel.
tip_z = P.lever.underside - P.lever.dimpleHeight
rise = dict(receiver_crest_mm=round(P.receiver.camFloor - tip_z, 4), receiver_free_gap_above_lever_mm=round(P.receiver.ceiling - P.lever.underside - P.lever.thickness, 4),
            flat_lip_mm=round(-tip_z, 4), receiver_without_channel_mm=round(P.receiver.lower - tip_z, 4))
rise["receiver_jaw_flex_needed_mm"] = round(rise["receiver_crest_mm"] - rise["receiver_free_gap_above_lever_mm"], 4)
blocked = receiver(track=False)

# The stamp leaves the cutter with the levers parked: the receiver and stamp move along Z past everything on the cutter.
lift, parked_lever = {}, turned(L, 90)
for k in range(1, 41):
    for s, label in ((R, "receiver"), (S, "stamp")):
        for other, what in ((C, "cutter"), (parked_lever, "parked lever"), (PA, "pin"), (PB, "pin")):
            v = vol(s.translate(V(0, 0, k*0.5)), other)
            if v > 1e-6:
                lift[f"{label} / {what}"] = max(v, lift.get(f"{label} / {what}", 0))
# The receiver slides in along the groove before the stamp goes into the cutter.
slide = max(vol(R.translate(V(-k*0.25, 0, 0)), S) for k in range(0, 41))
# The joined pin enters from the lever side; the clip is pushed on from outside, under the ear.
shaft = rod()
pin_in = max(vol(shaft.translate(V(0, 0, k*0.25)), s) for k in range(0, 45) for s in (C, L))
clip_in = max(vol(K.translate(V(-k*0.25, 0, 0)), C) for k in range(0, 41))

e, p, c = P.ear, P.pin, P.clip
shoulder_over = p.shoulder - c.inside
ear_top = -e.thickness
pad_clear = cyl(e.parkingHole - 0.002, -5, 1, *polar(P.dimpleRadius, 90)).intersect(C).Volume()
pivot_clear = cyl(e.pivotHole - 0.002, -5, 1, PIVOT).intersect(C).Volume()
assert pad_clear < 1e-6 and pivot_clear < 1e-6
plain = rim(plain=True)
blade = box(-8, 6, -21, 21, -P.cutter.height - 1, -P.cutter.lipHeight)
added = round(C.Volume() - plain.Volume(), 4)
wall_zone = box(P.stampEdgeX - P.cutter.clearance - P.cutter.wall, 6, -21, 21, -18, 1)
clearances = dict(
    lever_to_pressing_face=round(P.lever.bossBottom, 4), pin_head_to_lever=round(p.headUnderside - P.lever.underside - P.lever.thickness, 4),
    pin_to_holes_diametral=round(e.pivotHole - p.shaft, 4), lever_to_receiver_roof=gap(B, box(5.2, 10.8, -6.5, 4.6, P.receiver.ceiling, 7)),
    lever_to_receiver_lower_jaw=round(P.lever.underside - P.receiver.lower, 4), dimple_to_parking_hole_radial=round((e.parkingHole - P.lever.dimple)/2, 4),
    receiver_to_cutter_bore=gap(R, C), receiver_to_parked_lever=gap(R, turned(L, 90)), parked_lever_to_stamp=gap(S, turned(L, 90)),
    clip_to_ear=gap(K, cyl(e.diameter, ear_top, 0, PIVOT).cut(cyl(e.pivotHole, -4, 1, PIVOT))), clip_to_pin_shoulder=round(ear_top - c.earGap - c.thickness - (p.headUnderside - p.shaftLength - p.grooveLength), 4),
    clip_to_cutter_wall=gap(K, plain.intersect(wall_zone)), clip_to_groove_diametral=round(c.inside - p.groove, 4), clip_total_axial_in_groove=round(p.grooveLength - c.thickness, 4),
    pin_tip_to_cutter_wall=gap(PA, plain.intersect(wall_zone)), rail_side_fit_per_side=round((P.groove.mouth - P.rail.neck)/2, 4), rail_to_groove_floor=round(P.groove.depth - P.rail.depth, 4))
backing = dict(nominal=P.backing.nominal, under_groove=round(P.backing.nominal - P.groove.depth, 4), least_allowed_under_groove=P.backing.minRemaining,
               least_backing=round(P.groove.depth + P.backing.minRemaining, 4))
ear_body = cyl(e.clipRoom - 0.1, -6, 1, PIVOT).cut(cyl(e.pivotHole + 0.1, -7, 2, PIVOT)).intersect(C).BoundingBox()

audit = dict(
    revision="R23.5", note="Rigid nominal CAD only. Nothing has been printed, assembled or load tested.",
    parts=parts, per_set=vars(P.perSet),
    assembled=dict(fixed_parts_overlap_mm3=static, locked_0deg=dict(unintended=locked[0], dimple_receiver=locked[1], dimple_cutter=locked[2]),
                   parked_90deg=dict(unintended=parked[0], dimple_receiver=parked[1], dimple_cutter=parked[2])),
    sweep=dict(step_deg=step, poses=n, unintended=unintended, unintended_count=len(unintended),
               intended_cam_overlap=dict(
                   receiver_crest=dict(max_mm3=max(receiver_cam), at_deg=receiver_cam.index(max(receiver_cam))*step, span_deg=span(receiver_cam)),
                   flat_lip=dict(max_mm3=max(lip_cam), at_deg=lip_cam.index(max(lip_cam))*step, span_deg=span(lip_cam)))),
    lever_tip_rise=rise, dimple_in_receiver_without_channel_at_0deg_mm3=vol(D, blocked),
    motion=dict(stamp_out_of_cutter_with_levers_parked_mm3=lift, receiver_slide_in_mm3=slide, joined_pin_insertion_mm3=pin_in, clip_push_on_from_outside_vs_cutter_mm3=clip_in),
    cutter=dict(pivot_hole_open=True, parking_hole_open=True, pivot_bearing_thickness_mm=round(ear_body.zlen, 4), pad_rim_mm=round((e.pad - e.parkingHole)/2, 4), ear_rim_mm=round((e.diameter - e.pivotHole)/2, 4),
                blade_change_mm3=round(abs(C.intersect(blade).Volume() - plain.intersect(blade).Volume()), 6),
                wall_change_mm3=round(plain.intersect(wall_zone).cut(C).Volume(), 6), volume_added_by_ear_and_holes_mm3=added, bodies=len(C.Solids()), valid=C.isValid()),
    clearances_mm=clearances, backing_mm=backing,
    hold=dict(clip_inside_mm=c.inside, shoulder_mm=p.shoulder, rigid_interference_mm=round(shoulder_over, 4),
              clip_opening_mm=round(c.inside*math.sin(math.radians((360 - c.wrapDeg)/2)), 4), groove_mm=p.groove,
              text="The clip cannot pass rigidly over the pin shoulder. A seated CAD fit does not prove assembly; try the split halves on a coupon first."),
)
assert all(v < 1e-6 for v in static.values()), static
assert not unintended and not locked[0] and not parked[0] and max(locked[1:] + parked[1:]) < 1e-6
assert not lift and max(slide, pin_in, clip_in) < 1e-6, (lift, slide, pin_in, clip_in)
audit["parts"]["grooveTool"]["removed_from_straight_edge_mm3"] = round(stamp(True).Volume() - S.Volume(), 4)
assert abs(S.Volume() - stamp(True).cut(tool().rotate(O, X, 180).translate(V(P.stampEdgeX, 0, P.stampRearZ))).Volume()) < 1e-6
out = ROOT/"docs/research/duolock/audit.json"
out.write_text(json.dumps(audit, indent=2) + "\n", newline="\n")
print(json.dumps(audit, indent=2))

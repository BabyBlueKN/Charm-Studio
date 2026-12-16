"""Builds the three finalists on a straight edge, an outward curve and an inward curve, checks every solid and moves every
part through its whole path. Writes data/audit.json and exports/*.step. Rigid and nominal: nothing has been printed.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/check.py [click] [insert] [slide]     named parts only: the rest of audit.json stays
"""
import json
import math
import sys

import cadquery as cq
import numpy as np

from check_parts import BACK, RELIEF, Edge, cutter, needed, stamp
from parts import C, DEEP, GAP, HERE, HOME, I, Insert, K, LIP, N, NUB_Z, S, SLIDE_HOME, Slide, T0, T1, V, WALL, Click, box, notch_tool, slab, vol

OUT = HERE/"exports"
OUT.mkdir(exist_ok=True)


def sound(s, name):
    q = dict(valid=bool(s.isValid()), bodies=len(s.Solids()), volume_mm3=round(s.Volume(), 2))
    assert q["valid"] and q["bodies"] == 1, (name, q)
    return q


want = sys.argv[1:] or ["click", "insert", "slide"]
audit = json.loads((HERE/"data/audit.json").read_text()) if sys.argv[1:] else {}
audit.update(note="Rigid nominal CAD. Nothing has been printed, assembled or load tested.", units="mm, mm3, degrees")
edges = {"straight": 0., "outward_R20": 1/20, "outward_R40": 1/40, "inward_R30": -1/30}
heights = np.round(np.arange(-12, 14.01, .1), 2)

# ---- click and insert ----------------------------------------------------------------------------------------------
for name, cls in (("click", Click), ("insert", Insert)):
    if name not in want:
        continue
    audit[name] = {}
    for label, k in edges.items():
        e = Edge(k)
        fit = e.suit(cls)
        if fit is None:
            audit[name][label] = "does not fit"
            continue
        beyond, stand, tilt = fit
        m = cls(stand, tilt)
        a, b = (T0, T1) if cls is Click else (m.span[0] - 2, m.span[1] + 2)
        body = cutter(e).fuse(m.body(e.wall_pts(a, b)))
        bore = e.band(-14, GAP, -1, 18)
        body = body.cut(bore)
        for c in m.cuts():
            body = body.cut(c)
        body = body.clean()
        st = stamp(e)
        loose = (lambda d: m.finger(d)) if cls is Click else (lambda d: m.part(d))
        parts = {"stamp": sound(st, "stamp")}
        if cls is Click:
            whole = body.fuse(loose(0)).clean()
            parts["cutter_with_finger"] = sound(whole, label)
        else:
            whole = None
            parts["cutter"], parts["insert"] = sound(body, label), sound(loose(0), label)
        # The frame of an insert meets the ear nowhere; a click finger meets the cutter only at its root.
        root = m.band(C["armLength"] - .02, C["armLength"] + 3, -1, 9, -1, 9)
        rest = round(vol(loose(0).cut(root) if cls is Click else loose(0), body), 4)
        res = dict(standoff=stand, lean_deg=tilt, beyond_lip=round(beyond, 2), parts=parts, unintended_at_rest=rest, stamp_in_cutter_at_home=round(vol(st.translate(V(0, 0, HOME)), body), 4),
                   stamp_on_finger_at_home=round(vol(st.translate(V(0, 0, HOME)), loose(0)), 4))
        # Move the stamp from outside, past the nub, home, and on through the blade end.
        worst_body = worst_nub = worst_bent = peak = 0.
        fingers = {}
        for h in heights:
            d = needed(h, C["reach"])
            peak = max(peak, d)
            # the bent nub turns a little, so its leading corner needs up to this much more travel
            q = round(math.ceil((d + (C["nubWidth"]/2*1.5*d/C["armLength"] + e.k*0 + .02 if d else 0))*50)/50, 3)
            if q not in fingers:
                fingers[q] = loose(q)
                worst_bent = max(worst_bent, vol(fingers[q].cut(root) if cls is Click else fingers[q], body))
            s = st.translate(V(0, 0, float(h)))
            worst_body = max(worst_body, vol(s, body))
            worst_nub = max(worst_nub, vol(s, fingers[q]))
        res["movement"] = dict(poses=len(heights), from_mm=float(heights[0]), to_mm=float(heights[-1]), step=.1, stamp_hits_cutter=round(worst_body, 4), stamp_hits_moved_finger=round(worst_nub, 4),
                               bent_finger_hits_cutter=round(worst_bent, 4), nub_travel=round(peak, 3), largest_drawn_travel=max(fingers), room_in_outer_slot=C["outerSlot"])
        if cls is Insert:
            hit = 0.
            for o in np.arange(0, 9.01, .25):
                hit = max(hit, vol(loose(0).translate(V(o*math.cos(m.tilt), o*math.sin(m.tilt), 0)), body))
            res["insert_slides_in"] = round(hit, 4)
            key = m.key()
            res["key"] = dict(in_cutter=round(vol(key, body), 4), in_insert=round(vol(key, loose(0)), 4), holds_insert_pulled_out_0p5_mm=vol(loose(0).translate(V(.5*math.cos(m.tilt), .5*math.sin(m.tilt), 0)), key) > .5)
        audit[name][label] = res
        print(name, label, {k: v for k, v in res.items() if k != "parts"}, flush=True)
        if label == "straight":
            cq.exporters.export(cq.Workplane(obj=whole or body), str(OUT/f"{name}_cutter_piece.step"))
            cq.exporters.export(cq.Workplane(obj=st), str(OUT/"stamp_edge_piece.step"))
            if whole is None:
                cq.exporters.export(cq.Workplane(obj=loose(0)), str(OUT/"insert.step"))

# ---- slide -----------------------------------------------------------------------------------------------------------
if "slide" in want:
    audit["slide"] = {}
for label, k in edges.items() if "slide" in want else ():
    e = Edge(k)
    # the bolt comes in two lengths; take the first whose channel stays out of the cutter's 2 mm wall
    w = S["plateBottom"]/2 + S["clearance"]
    m = Slide(next(x for x in S["stands"] if min(e.dist(x, t) for t in (0, w)) >= WALL - .02))
    bore = e.band(-14, GAP, -1, 18)
    body = cutter(e).fuse(m.body(e.wall_pts(-6.5, 6.5))).cut(bore)
    for c in m.cuts():
        body = body.cut(c)
    body = body.clean()
    st = stamp(e)
    shut, away = m.bolt(0), m.bolt(S["travel"])
    home = st.translate(V(0, 0, SLIDE_HOME))
    res = dict(stand=m.X0, open_nose_behind_bore=round(away.BoundingBox().xmin - GAP, 3), parts=dict(cutter=sound(body, label), bolt=sound(shut, label)), ear_beyond_lip=round(m.X1 - LIP, 2), grip_beyond_lip_shut=round(m.X1 + S["gripOut"] - LIP, 2),
               shut_bolt_in_cutter=round(vol(shut, body), 4), open_bolt_in_cutter=round(vol(away, body), 4), shut_bolt_in_stamp=round(vol(shut, home), 4), open_bolt_in_stamp=round(vol(away, home), 4))
    hit = dent = 0.
    core = box(-5, 30, -3.2, 3.2, -1, 9)
    for q in np.arange(0, S["travel"] + .001, .1):
        b = m.bolt(float(q))
        hit = max(hit, vol(b.intersect(core), body), vol(b, home))
        dent = max(dent, vol(b, body))
    res["bolt_travel"] = dict(poses=17, hits_except_side_bumps=round(hit, 4), side_bumps_pressed_mm3=round(dent, 3))
    res["stamp_passes_open_bolt"] = round(max(vol(st.translate(V(0, 0, float(h))), away) + vol(st.translate(V(0, 0, float(h))), body) for h in heights), 4)
    audit["slide"][label] = res
    print("slide", label, {k: v for k, v in res.items() if k != "parts"}, flush=True)
    if label == "straight":
        cq.exporters.export(cq.Workplane(obj=body), str(OUT/"slide_cutter_piece.step"))
        cq.exporters.export(cq.Workplane(obj=shut), str(OUT/"slide_bolt.step"))

audit["notch"] = dict(volume_mm3=round(stamp(Edge(0), False).Volume() - stamp(Edge(0)).Volume(), 3), from_rear=[round(N["centreFromRear"] - N["rootHalf"] - N["depth"], 3), round(N["centreFromRear"] + N["rootHalf"] + N["depth"], 3)],
                      least_backing=round(N["centreFromRear"] + N["rootHalf"] + N["depth"] + N["minRimInFront"], 3))
(HERE/"data/audit.json").write_text(json.dumps(audit, indent=2) + "\n", newline="\n")

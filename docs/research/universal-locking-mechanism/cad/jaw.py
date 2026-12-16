"""A new jaw and a new pivot for the rotating lever. The lever's plan, its bump, the ear and the lock places stay those of R23.5
(packages/kernel/research/duolock/lock.py).

Pivot: the lever carries its own post with two wings of different width. It drops through a hole of the same shape only when the
lever points out and back (225 degrees, outside the 0 to 90 it works in); turned in, the wings sit under the ear. No pin, no clip.

The jaw is one profile pushed out along the lever, so it prints standing on its end without supports. The lever's bump must pass a
throat between a ridge on the jaw's floor and the jaw's springy roof. It is glued into a seat 0.4 mm deep in the stamp's back.
Frame as in lock.py: X from the cutter into the stamp, Z away from the dough, pressing face z = 0, stamp's back z = -1.95.

    <CadQuery python with matplotlib and trimesh> docs/research/universal-locking-mechanism/cad/jaw.py
"""
import json
import math
import sys

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np
import trimesh

from figures import CUT, FIG, INK, MOVE, STAMP, dim, fill, frame, note, show
from parts import HERE, vol

sys.path.insert(0, str(HERE.parents[2]/"packages/kernel/research/duolock"))
import lock as L

J, KEY = (json.loads((HERE/"data/params.json").read_text())[k] for k in ("jaw", "key"))
V, REAR, BLUE = cq.Vector, L.P.stampRearZ, "#7aa0c9"
TIP, TOP = L.P.lever.underside - L.P.lever.dimpleHeight, L.P.lever.underside + L.P.lever.thickness
X0, X1 = J["from"], J["from"] + J["length"]
OUT = HERE/"coupons"


def profile(overlap=J["overlap"], seat=J["seat"], roof=True):
    """(y, z) outline. The throat is the lever's own height at its bump less `overlap`."""
    floor, ceil = TIP - J["floorGap"], TOP + J["roofGap"]
    ridge = ceil - (TOP - TIP - overlap)
    r, w, y, a = ridge - floor, J["ridgeFlat"]/2, J["ridgeAt"], J["side"]
    inner = [(J["front"], REAR - seat), (J["front"], floor), (y + w + r, floor), (y + w, ridge), (y - w, ridge), (y - w - r, floor), (J["stop"], floor), (J["stop"], J["stopTop"]), (a + J["wall"], J["stopTop"])]
    if not roof:
        return [(a, REAR - seat), *inner, (a, J["stopTop"])]
    f = .6
    return [(a, REAR - seat), *inner, (a + J["wall"], ceil - f), (a + J["wall"] + f, ceil), (J["front"] - .5, ceil), (J["front"], ceil + .5), (J["front"], ceil + J["roof"]), (a + .8, ceil + J["roof"]), (a, ceil + J["roof"] - .8)]


def jaw(**k):
    s = L.along_x(X0, X1 - X0, profile(**k))
    c = J["corner"]        # the corner nearest the cutter's bore is cut off, so the jaw also suits tighter curves
    wedge = cq.Workplane("XY", origin=(0, 0, -9)).polyline([(X0 - 1, J["side"] - 1), (X0 + c + 1, J["side"] - 1), (X0 - 1, J["side"] + c + 1)]).close().extrude(20).val()
    return s.cut(wedge).clean()


def seat(depth=J["seat"]):
    g = J["seatGap"]
    return L.box(L.P.stampEdgeX - 1, X1 + g, J["side"] - g, J["front"] + g, REAR - depth, REAR + 1)


def sector(width, at, r, z0, z1):
    """Wedge of a disc round the pivot, `width` degrees wide, centred on the direction `at`."""
    far = [L.polar(2*r, at + width*(k/8 - .5)) for k in range(9)]
    w = cq.Workplane("XY", origin=(0, 0, z0)).polyline([(L.PIVOT, 0), *far]).close().extrude(z1 - z0).val()
    return w.intersect(L.cyl(2*r, z0, z1, L.PIVOT))


WINGS = ((KEY["wideDeg"], 0), (KEY["narrowDeg"], 180))          # directions in the hole: the wide one towards the cutter's wall


def lever():
    """One piece. Wings have a 45 degree shoulder, so it prints upside down, top on the bed, without supports."""
    z = -L.P.ear.thickness - KEY["play"]
    r0, r1 = KEY["post"]/2, KEY["radius"]
    low = z - (r1 - r0) - KEY["rim"]
    ring = L.cone(2*r1, 2*r0, z - (r1 - r0), z, L.PIVOT).fuse(L.cyl(2*r1, low, z - (r1 - r0), L.PIVOT))
    s = L.lever().fuse(L.cyl(KEY["post"], low, 1, L.PIVOT), L.cyl(6, L.P.lever.bossBottom, L.P.lever.underside + L.P.lever.thickness, L.PIVOT),
                       L.cone(KEY["foot"], L.P.lever.hub, L.P.lever.bossBottom, L.P.lever.underside, L.PIVOT))     # the lever's old bore is filled
    for w, at in WINGS:
        s = s.fuse(ring.intersect(sector(w, at - KEY["insertDeg"], 5, low - 1, 0)))
    return s.clean()


def keyhole(hole=KEY["hole"]):
    s = L.cyl(hole, -5, 1, L.PIVOT)
    for w, at in WINGS:
        s = s.fuse(sector(w + 2*KEY["slotGapDeg"], at, KEY["slotRadius"], -5, 1))
    return s.clean()


def cutter():
    return L.rim().cut(keyhole()).clean()


def turned(s, deg, up=0.):
    return s.rotate(V(L.PIVOT, 0, 0), V(L.PIVOT, 0, 1), deg).translate(V(0, 0, up))


def spring(overlap):
    """Roof as a cantilever on a wall that also bends a little: strain at its root, and force."""
    t, b, w = J["roof"], J["length"], J["wall"]
    ln, high, E = J["front"] - .5 - J["side"] - w, TOP + J["roofGap"] - J["stopTop"], 2000.
    soft = 1 + 3*high/ln*(t/w)**3
    k = 3*E*b*t**3/12/ln**3/soft
    push = k*overlap*(1 + .35)/(1 - .35)
    arm = 17.0 - 1.5 - L.PIVOT
    return dict(strain_pct=round(150*t*overlap/ln**2/soft, 2), roof_lift_N=round(k*overlap, 1), finger_push_N=round(push*L.P.dimpleRadius/arm, 1))


def audit():
    j, st, rim, lev = jaw(), L.stamp(True).cut(seat()).clean(), cutter(), lever()
    for n, s in dict(jaw=j, stamp=st, cutter=rim, lever=lev).items():
        assert s.isValid() and len(s.Solids()) == 1, n
    low = L.along_x(X0, X1 - X0, profile(roof=False))
    lift = TOP + J["roofGap"] - (TOP - TIP - J["overlap"]) - TIP         # how far the ridge lifts the lever's bump
    rest = dict(locked=round(vol(lev, j), 4), parked=round(vol(turned(lev, 90), j), 4), jaw_in_stamp=round(vol(j, st), 4), jaw_in_cutter=round(vol(j, rim), 4), lever_in_stamp=round(vol(lev, st), 4))
    raised, roof, first, last = 0., 0., None, None
    for a in np.arange(0, 90.01, .5):
        raised = max(raised, vol(turned(lev, a, lift + .001), low))
        o = vol(turned(lev, a), j)
        roof = max(roof, o)
        if o > 1e-3:
            first, last = first if first is not None else float(a), float(a)
    # the stamp with its jaw goes through the cutter, both ways; the levers are parked
    away = turned(lev, 90)
    through = max(vol(x.translate(V(0, 0, float(h))), y) for h in np.arange(-22, 22.01, .5) for x in (j, st) for y in (rim, away))
    # the pivot: free to turn all the way, comes out at one place only
    # (the bump rides over the pressing face by tipping the lever, as today: counted apart)
    no_bump = lev.cut(L.box(L.DIMPLE - 2.5, L.DIMPLE + 2.5, -3, 3, -5, L.P.lever.underside - .01)).clean()
    turn_hits = max(vol(turned(no_bump, a), rim) for a in range(0, 360, 5))
    turn_stamp = max(vol(turned(no_bump, a), st) for a in range(0, 360, 5))
    out_hits = max(vol(turned(lev, KEY["insertDeg"], float(h)), x) for h in np.arange(0, 9.1, .5) for x in (rim, j, st))
    held = {a: round(max(vol(turned(lev, a, float(h)), rim) for h in (.6, 1.2)), 3) for a in range(0, 360, 5)}
    free = [a for a, v in held.items() if v < 1e-3]
    # the bump must rise `lift` in the throat: tip the lever about the far edge of its foot
    foot, tip = V(L.PIVOT - KEY["foot"]/2, 0, 0), math.degrees(math.asin((lift + L.P.lever.bossBottom)/(L.P.dimpleRadius + KEY["foot"]/2)))
    tipped = lev.translate(V(0, 0, -L.P.lever.bossBottom)).rotate(foot, foot.add(V(0, 1, 0)), -tip)
    post, M = math.pi*KEY["post"]**3/32, 10*(17.0 - 1.5 - L.PIVOT)
    lb = lev.BoundingBox()
    pivot = dict(turning_overlap_without_bump=round(turn_hits, 4), turning_in_stamp=round(turn_stamp, 4), bump_below_pressing_face_mm=round(-TIP, 2), taking_out_at_225_overlap=round(out_hits, 4), comes_out_at_deg=free, least_grip_0_to_90_mm3=min(held[a] for a in range(0, 91, 5)),
                 tipped_deg=round(tip, 2), tipped_in_cutter_mm3=round(vol(tipped, rim), 4), reach_below_pressing_face_mm=round(-lb.zmin, 2), above_pressing_face_mm=round(lb.zmax, 2), lever_g=round(lev.Volume()*1.21/1000, 2),
                 bending_MPa_at_10N_on_finger=dict(new_post_5mm=round(M/post, 1), old_pin_at_3mm_groove=round(M/(math.pi*27/32), 1)))
    b = j.BoundingBox()
    out = dict(note="Rigid nominal CAD and hand formulas. Nothing printed.", at_rest_overlap_mm3=rest, pivot=pivot, swing=dict(step_deg=.5, click_from_to_deg=[first, last], lever_raised_hits_floor_side=round(raised, 4), lift_at_bump_mm=round(lift, 2)),
               stamp_and_jaw_through_cutter_overlap=round(through, 4), size_mm=[round(b.xlen, 2), round(b.ylen, 2), round(b.zlen, 2)], above_pressing_face_mm=round(b.zmax, 2), jaw_g=round(j.Volume()*1.21/1000, 2),
               glue_face_mm2=round((X1 - X0)*(J["front"] - J["side"]) - J["corner"]**2/2, 0), backing_left_mm=round(4 - J["seat"], 2), bending_stiffness_left_pct=round(100*((4 - J["seat"])/4)**3),
               spring={n: spring(J["overlap"] + d) for n, d in (("loose_print", -.2), ("nominal", 0), ("tight_print", .2))},
               old_jaw=dict(above_pressing_face_mm=L.receiver().BoundingBox().zmax, backing_left_mm=1.95, side_fit_mm=.05))
    (HERE/"data/jaw.json").write_text(json.dumps(out, indent=2) + "\n", newline="\n")
    print(json.dumps(out, indent=1), flush=True)
    return j, st, rim, lev


def pictures(j, st, rim, lev):
    low = rim.intersect(L.box(-20, 20, -20, 20, -6, 5))
    view, at = ((-.8, -1.1, .75), (0, 0, 1)), (0, 0, 0)
    fig = plt.figure(figsize=(17, 5.4))
    show(fig.add_subplot(131), [(st, STAMP, (0, 0, -5)), (j, BLUE, (0, 0, 3))], ((-.9, .9, .8), (0, 0, 1)), "The jaw and its seat, 0.4 mm deep", zoom=1.3)
    show(fig.add_subplot(132), [(st, STAMP, at), (low, CUT, at), (j, BLUE, at), (turned(lev, 60), MOVE, at)], ((-.7, 1.1, .8), (0, 0, 1)), "Lever on its way in", zoom=1.3)
    show(fig.add_subplot(133), [(st, STAMP, at), (low, CUT, at), (j, BLUE, at), (lev, MOVE, at)], ((-.7, 1.1, .8), (0, 0, 1)), "Shut", zoom=1.3)
    fig.subplots_adjust(0, 0, 1, .93, .01)
    fig.savefig(FIG/"jaw-3d.png", dpi=120)
    plt.close(fig)
    # section across the lever, through its bump: turn the model so that y runs to the right
    turn = lambda s: s.rotate(V(L.DIMPLE, 0, 0), V(L.DIMPLE, 0, 1), -90).translate(V(-L.DIMPLE, 0, 0))
    ang = math.degrees(math.asin(J["ridgeAt"]/L.P.dimpleRadius))
    lift = TOP + J["roofGap"] - (TOP - TIP - J["overlap"]) - TIP
    fig, ax = plt.subplots(1, 2, figsize=(14, 5.8))
    for a, s, t in ((ax[0], lev, "Shut: the bump lies behind the ridge, nothing is bent"), (ax[1], turned(lev, ang, lift), "Passing the throat: the roof gives way by 0.25 (drawn unbent)")):
        for q, c in ((st, STAMP), (j, BLUE), (s, MOVE)):
            fill(a, turn(q), "xz", 0, c)
        frame(a, (-10, 9.5), (-7.5, 7.5), t)
    a = ax[0]
    note(a, "springy roof, 1.25 thick", (-1, 4.4), (1, 6.7))
    note(a, "stop for the lever", (-3.6, 1.2), (-7.9, 3.2))
    note(a, "ridge, both sides 45°", (J["ridgeAt"], -.1), (7.4, 1.8))
    note(a, "glued into a seat\n0.40 deep", (3.4, -2.3), (7.2, -3.2))
    note(a, "3.60 of 4.00 is left", (-7.2, -4), (-6.8, -6.9))
    note(a, "lever and bump as now", (1.5, 2.4), (6.6, 4.6))
    fig.tight_layout()
    fig.savefig(FIG/"jaw-section.png", dpi=120)
    plt.close(fig)


    # the pivot: put in from the hand's side, turned in, and seen from the blade's side
    up, below = ((-1.1, -.5, .8), (0, 0, 1)), ((-1.1, -.6, -.9), (0, 0, 1))
    fig = plt.figure(figsize=(17, 5.4))
    show(fig.add_subplot(131), [(low, CUT, at), (turned(lev, KEY["insertDeg"], 9), MOVE, at)], up, "Drops in only when it points out and back", zoom=1.2)
    show(fig.add_subplot(132), [(low, CUT, at), (turned(lev, 90), MOVE, at)], up, "Turned in: trapped. Here parked", zoom=1.2)
    show(fig.add_subplot(133), [(low, CUT, at), (turned(lev, 90), MOVE, at)], below, "From the blade side: the wings hold it", zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .93, .01)
    fig.savefig(FIG/"pivot-3d.png", dpi=120)
    plt.close(fig)


def plate():
    """Test plate 1: a piece of cutter edge with three locks, the piece of stamp that belongs in it, levers and jaws.
    The three jaws differ in how hard they click, the three pivot holes in how loose they are. Pressing faces and ears are printed the way a real cutter is."""
    step, over, holes, z0 = 24., (.15, .25, .35), (5.3, 5.4, 5.5), REAR - 4
    y0, y1 = -10., 2*step + 18
    c = L.P.cutter
    bore = L.P.stampEdgeX - c.clearance
    wall = bore - c.wall
    prof = [(bore, 0), (bore, z0), (wall, z0), (wall, -c.lipHeight), (wall - c.lipExtension, -c.lipFlange), (wall - c.lipExtension, 0)]
    edge = cq.Workplane("XZ", origin=(0, y1, 0)).polyline(prof).close().extrude(y1 - y0).val()
    room = lambda s, i: s.translate(V(0, i*step, 0))
    for i in range(3):
        edge = edge.cut(room(L.ear().translate(V(0, 0, -L.P.ear.thickness)), i)).fuse(room(L.ear(), i))
    for i in range(3):
        edge = edge.cut(room(keyhole(holes[i]), i), room(L.cyl(L.P.ear.parkingHole, -5, 1, *L.polar(L.P.dimpleRadius, 90)), i))
    strip = L.box(L.P.stampEdgeX, 16, y0, y1, z0, REAR)
    for side, (a, b_) in {-1: (y0 - 5, y0 - .2), 1: (y1 + .2, y1 + 5)}.items():      # end blocks keep the stamp piece in place
        y = y0 if side < 0 else y1
        edge = edge.fuse(L.box(wall - 1, 16, a, b_, z0, 0), L.box(wall, bore, min(y, b_, a) if side > 0 else a, max(y, a, b_) if side < 0 else b_, z0, 0),
                         L.box(9, 12, min(y - side*1.2, a) if side > 0 else a, b_ if side > 0 else y + 1.2, z0, 0))
        strip = strip.cut(L.box(8.8, 12.2, y - 1.4 if side > 0 else y - 1, y + 1 if side > 0 else y + 1.4, z0 - 1, 0))
    for i in range(3):
        strip = strip.cut(room(seat(), i))
        for k in range(i + 1):
            strip = strip.cut(L.cyl(1.4, REAR - .6, 0, 14, i*step - 5 + 2.4*k))
    edge, strip, lev = edge.clean(), strip.clean(), lever()
    stand = lambda s: L.on_bed(s.rotate(L.O, L.Y, 90))     # on the end away from the cutter; the cut corner is up
    parts = {"coupon1-cutter": L.on_bed(edge.rotate(L.O, L.X, 180)), "coupon1-stamp": L.on_bed(strip), "coupon1-lever": L.on_bed(lev.rotate(L.O, L.X, 180))}
    fits = dict(stamp_in_cutter=round(vol(strip, edge), 4))
    jaws = []
    for i, o in enumerate(over):
        q = jaw(overlap=o)
        for k in range(i + 1):
            q = q.cut(L.box(X1 - .5, X1 + 1, J["side"] - 1, J["side"] + .5, REAR + .2 + 1.2*k, REAR + .8 + 1.2*k))
        jaws.append(q.clean())
        parts[f"coupon1-jaw-{i + 1}"] = stand(jaws[-1])
        for a in (0, 90):
            l = room(turned(lev, a), i)
            fits[f"lock_{i + 1}_lever_{a}"] = round(vol(l, edge) + vol(l, strip) + vol(l, room(jaws[-1], i)), 4)
        fits[f"jaw_{i + 1}"] = round(vol(room(jaws[-1], i), strip) + vol(room(jaws[-1], i), edge), 4)
    res = {}
    for n, s in parts.items():
        cq.exporters.export(cq.Workplane(obj=s), str(OUT/f"{n}.step"))
        cq.exporters.export(cq.Workplane(obj=s), str(OUT/f"{n}.stl"), tolerance=.01, angularTolerance=.1)
        m = trimesh.load(OUT/f"{n}.stl")
        assert m.is_watertight and s.isValid() and len(s.Solids()) == 1 and abs(m.bounds[0][2]) < 1e-6, n
        res[n] = dict(size_mm=[round(float(v), 2) for v in m.bounds[1] - m.bounds[0]], volume_mm3=round(s.Volume()))
    out = dict(note="Calculated from the CAD. Nothing printed.", ridge_overlaps_mm=over, pivot_holes_mm=holes, overlaps_mm3=fits, spring={str(o): spring(o) for o in over}, parts=res)
    (HERE/"data/coupon.json").write_text(json.dumps(out, indent=2) + "\n", newline="\n")
    print(json.dumps(out, indent=1))
    items = [(edge, CUT, (0, 0, 0)), (strip, STAMP, (0, 0, 0))]
    for i, a in enumerate((0, 90, 50)):
        items += [(jaws[i], BLUE, (0, i*step, 0)), (turned(lev, a), MOVE, (0, i*step, 0))]
    fig = plt.figure(figsize=(15, 5.6))
    show(fig.add_subplot(121), items, ((-.9, -.9, .9), (0, 0, 1)), "Put together: shut, open and half way", zoom=1.4)
    flat = [(parts["coupon1-cutter"], CUT, (0, 0, 0)), (parts["coupon1-stamp"], STAMP, (22, 0, 0))] + [(parts["coupon1-lever"], MOVE, (46, 14*k - 21, 0)) for k in range(4)] + [(parts[f"coupon1-jaw-{k}"], BLUE, (68, 15*n - 22, 0)) for n, k in enumerate((1, 2, 3, 2))]
    show(fig.add_subplot(122), flat, ((-.4, -1, 1.1), (0, 0, 1)), "As printed, no supports", zoom=1.4)
    fig.subplots_adjust(0, 0, 1, .94, .01)
    fig.savefig(FIG/"coupon1.png", dpi=120)


if __name__ == "__main__":
    if "plate" not in sys.argv[1:]:
        pictures(*audit())
    plate()

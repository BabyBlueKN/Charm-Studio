"""Test plate 28, the swing latch: a 45 mm round cutter 12 high, a stamp blank with a stub for a handle, levers, left and right covers.
Checks everything through the whole travel. Writes data/latch.json and coupons/coupon28-*.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/latch_plate.py
"""
import json
import math

import cadquery as cq
import trimesh

import latch as k
from parts import GAP, HERE, V, WALL, put, vol
from side_plate import flat

R, TALL, T = 22.5, 12.0, k.T
SITES = [dict(p=(R, 0), angle=0, hand=1), dict(p=(-R, 0), angle=180, hand=-1)]
TURNS = [0, 5, 10, 20, 30, 40, 50, 60, 70, 75, 80]
res = dict(note="Calculated from the nominal CAD. Nothing printed.", checks={})


def cyl(r, z0, z1):
    return cq.Solid.makeCylinder(r, z1 - z0, V(0, 0, z0))


def cutter():
    cone = lambda r0, r1, a, b: cq.Solid.makeCone(r0, r1, b - a, V(0, 0, a))
    s = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + 2 - 1.5*(TALL - 4)/13, 4, TALL), cyl(R + WALL + 4, 0, 2.5), cone(R + WALL + 4, R + WALL, 2.5, 4))
    return s.cut(cyl(R + GAP, -1, TALL + 1), *[put(k.window(), q) for q in SITES]).clean()


def stamp():
    s = cyl(R, k.H, k.H + 4).fuse(cyl(7.5, -4, k.H + .1))
    return s.cut(*[put(c, q) for q in SITES for c in k.seats()]).clean()


def require(name, value, ok):
    res["checks"][name] = dict(value=value, passed=bool(ok))
    print("PASS" if ok else "FAIL", name, value, flush=True)


def save(part, name):
    path = HERE/"coupons"/f"coupon28-{name}.stl"
    cq.exporters.export(cq.Workplane(obj=part), str(path), tolerance=.01, angularTolerance=.1)
    m, b = trimesh.load(path), part.BoundingBox()
    require(f"{name}_one_closed_solid_size_mm", [round(b.xlen, 2), round(b.ylen, 2), round(b.zlen, 2)], part.isValid() and len(part.Solids()) == 1 and m.is_volume and m.body_count == 1)


def click():
    """The spring as a beam. E 1860 MPa flat, Bambu's sheet. The hub pushes at an angle, so the leaf moves further than the click is deep."""
    e, t, long = 1860, T["leaf"], T["leafRoot"] - T["bumpAt"]
    high, press = k.H - (k.CEIL + T["leafGap"]), T["click"] - .05
    bend = press/abs(math.cos(k.CONTACT))
    push = e*high*t**3/(4*long**3)*bend
    normal = push/abs(math.cos(k.CONTACT))
    turn = normal*math.tan(math.radians(45) + math.atan(.3))
    return dict(leaf_moves_mm=round(bend, 2), strain_percent=round(150*t*bend/long**2, 2), force_at_the_thumb_N=round(turn*T["hub"]/((T["tabFrom"] + T["tabTo"])/2), 1), assumed="friction 0.3, notch flank 45 degrees, E 1860 MPa")


if __name__ == "__main__":
    lv, br, c, s = {a: k.lever(a) for a in (-2, *TURNS, 82)}, k.bridge(), cutter(), stamp()
    pl = lambda p: [put(p, q) for q in SITES]
    worst = lambda pairs: round(max(vol(a, b) for a, b in pairs), 4)
    plain = br.cut(k.at([(-6, 1.5), (-2.0, 1.5), (-2.0, T["leafRoot"]), (-6, T["leafRoot"])], k.CEIL + .01, k.H + 1))
    v = worst([(lv[a], plain) for a in (-2, *TURNS, 82)])
    require("lever_free_in_the_cover_from_-2_to_82_deg_mm3", v, v < 1e-3)
    v = {a: round(vol(lv[a], br), 3) for a in TURNS}
    require("only_the_click_presses_mm3", v, v[0] < 1e-3 and v[80] < 1e-3 and v[40] > .05)
    v = [round(vol(k.lever(a), plain), 3) for a in (-5, 85)]
    require("solid_stops_past_both_ends_mm3", v, min(v) > .2)
    v = worst([(p, c) for a in (-2, *TURNS, 82) for p in pl(lv[a])])
    require("lever_free_in_the_cutter_all_the_way_mm3", v, v < 1e-3)
    v = worst([(p, s) for a in (-2, *TURNS, 82) for p in pl(lv[a])] + [(p, s) for p in pl(br)])
    require("lever_and_cover_free_of_the_stamp_and_handle_mm3", v, v < 1e-3)
    bore = cyl(R + GAP, -40, 60)
    v = [round(p.cut(bore).Volume(), 4) for p in (*pl(lv[80]), *pl(br))]
    require("open_nothing_stands_past_the_opening_mm3", v, max(v) < 1e-6)
    v = round(min(R + GAP - max(math.hypot(x.X, x.Y) for x in p.Vertices()) for p in pl(lv[80])), 2)
    require("open_lever_clear_of_the_cutter_mm", v, v >= .2)
    v = {f"{d:+.1f}": [round(vol(p.translate(V(0, 0, d)), c), 2) for p in pl(lv[0])] for d in (-1, -.35, .35, 1)}
    require("shut_the_stamp_cannot_leave_either_way_mm3", v, min(v["-1.0"] + v["+1.0"]) > .5 and max(v["-0.3"] + v["+0.3"]) < 1e-3)
    # A round stamp turned by hand: the first nose to meet its slot's near side is pushed open, until the second meets the far side of its own slot.
    spin = lambda p, a: p.rotate(V(0, 0, 0), V(0, 0, 1), a)
    right, left = pl(lv[0])
    stop = next(a for a in [x/2 for x in range(2, 60)] if vol(spin(left, -a), c) > .01)
    pushed = next(a for a in range(0, 82, 2) if vol(spin(put(k.lever(a), SITES[0]), -stop), c) < 1e-3)
    hold = [round(vol(spin(p, -stop).translate(V(0, 0, d)), c), 2) for p in (left, put(k.lever(pushed), SITES[0])) for d in (-1, 1)]
    v = dict(stamp_turns_deg=stop, first_lever_pushed_to_deg=pushed, still_hold_mm3=hold)
    require("stamp_turned_by_hand_until_it_stops_both_still_hold", v, min(hold) > .5)
    v = worst([(br.translate(V(0, 0, -d)), lv[0]) for d in (0, .3, .8, 1.5, 2.5, 4)])
    require("cover_goes_on_straight_down_over_the_lever_mm3", v, v < 1e-3)
    z = k.H + .2
    feet = br.intersect(cq.Solid.makeBox(60, 60, .2, V(-30, -30, z))).Solids()
    res["glue_area_mm2"] = [round(f.Volume()/.2, 1) for f in feet]
    res["click"] = click()
    b = k.bridge().fuse(lv[0]).BoundingBox()
    res["size_mm"] = dict(along_the_edge=round(b.ylen, 1), into_the_stamp=round(-b.xmin, 1), above_the_stamps_back=round(k.H - k.ROOF, 2), thumb_tab_above_the_back=k.H, bolt_travel_past_the_edge=T["reach"], through_the_wall_beyond_the_gap=round(T["reach"] - GAP, 2), thinnest_stamp_under_a_seat=round(4 - T["seat"], 2), under_the_click_spring=round(4 - T["seat"] - .3, 2))
    save(flat(c), "cutter")
    save(flat(s, True), "stamp")
    save(flat(k.lever(), True), "lever")
    save(flat(br, True), "cover-right")
    save(flat(br.mirror("XZ"), True), "cover-left")
    print(json.dumps({q: res[q] for q in ("glue_area_mm2", "click", "size_mm")}, indent=1))
    (HERE/"data/latch.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    assert all(v["passed"] for v in res["checks"].values())

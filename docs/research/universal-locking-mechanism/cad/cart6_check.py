"""Checks for plate 26 (cart6.py): plate 24's slide with a wide cap. Calculated from nominal CAD, mm and mm3; estimates marked.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/cart6_check.py
"""
import json

import trimesh

import cart5 as k5
import cart6 as k
from cart5_check import edge
from parts import HERE, V, box, vol
from side_plate import flat

K = k.K
o, h = k.Y_OPEN, k.Y_SHUT
res = dict(note="Calculated from the nominal CAD unless marked estimated. Nothing printed.", checks={})


def require(name, value, ok):
    res["checks"][name] = dict(value=value, passed=bool(ok))
    print("PASS" if ok else "FAIL", name, value, flush=True)


def clear(name, pairs, least=0.0):
    v = max(vol(a, b) for a, b in pairs)
    d = min(a.distance(b) for a, b in pairs)
    require(name, dict(max_mm3=round(v, 4), min_mm=round(d, 3)), v < 1e-7 and d >= least - 1e-9)


def holds(name, pairs):
    v = min(vol(a, b) for a, b in pairs)
    require(name, round(v, 4), v > 1e-4)


def save(part, name):
    path = HERE/"coupons"/f"coupon26-{name}.stl"
    import cadquery as cq
    cq.exporters.export(part, str(path), tolerance=.01, angularTolerance=.1)
    m = trimesh.load(path)
    b = part.BoundingBox()
    require(f"{name}_one_valid_solid_closed_mesh_size_mm", [round(b.xlen, 2), round(b.ylen, 2), round(b.zlen, 2)], part.isValid() and len(part.Solids()) == 1 and m.is_volume and m.body_count == 1)


if __name__ == "__main__":
    c, cv, plain = edge(), k5.cover(), k5.cover(click=False)
    steps = [o + i*k.STROKE/16 for i in range(17)]
    for name, part in dict(button=k.button(0), cap=k.cap(0), bent_cap=k.cap(0, K["flex"])).items():
        require(f"{name}_valid", part.isValid() and len(part.Solids()) == 1, part.isValid() and len(part.Solids()) == 1)
    clear("cap_and_button_assembled", [(k.cap(s), k.button(s)) for s in (o, 0, h)], .04)
    clear("cap_over_the_cutter", [(k.cap(s), c) for s in steps], .2)
    clear("cap_over_the_cover", [(k.cap(s), cv) for s in steps], .15)
    clear("cap_over_the_bolt", [(k.cap(s), k.bolt(s)) for s in steps])
    clear("button_in_the_cutter", [(k.button(s), c) for s in steps])
    clear("button_and_bolt", [(k.button(s), k.bolt(s)) for s in steps])
    clicks = [vol(k.button(s), cv) for s in steps]
    clear("button_in_the_cover_except_the_click", [(k.button(s), plain) for s in steps])
    require("only_the_click_presses_mm3", [round(x, 3) for x in clicks], clicks[0] < 1e-7 and clicks[-1] < 1e-7)
    clear("cover_and_button_go_in_over_the_bolt", [(k5.cover(K.get("coverFlex", k5.K["flex"])).fuse(k.button(0)).translate(V(0, 0, d)), c.fuse(k.bolt(0))) for d in (0, .5, 1, 2, 4)])
    clear("cap_pressed_on_with_its_tongues_bent", [(k.cap(0, K["flex"]).translate(V(0, 0, d)), k.button(0).fuse(cv).fuse(c)) for d in (0, .1, .2, .35, .6, 1, 2)])
    holds("cap_held_when_lifted_0_2_mm3", [(k.cap(s).translate(V(0, 0, .2)), k.button(s)) for s in (o, h)])
    holds("cap_drives_the_button_pushed_0_2_mm3", [(k.cap(s).translate(V(0, d, 0)), k.button(s)) for s in (o, h) for d in (-.2, .2)])
    holds("cap_pressed_down_0_15_rests_on_the_shoulder_mm3", [(k.cap(s).translate(V(0, 0, -.15)), k.button(s)) for s in (o, h)])
    clear("cap_pressed_down_0_15_clear_of_the_cover", [(k.cap(s).translate(V(0, 0, -.15)), cv) for s in (o, h)])
    yb = [(k.cap(s).BoundingBox().ymin, k.cap(s).BoundingBox().ymax) for s in (o, h)]
    require("cap_within_the_housing_along_the_rim_mm", dict(cap=[round(yb[0][0], 2), round(yb[1][1], 2)], housing=[round(k5.START, 2), round(k5.END, 2)]), yb[0][0] > k5.START and yb[1][1] < k5.END)
    require("tongue_bend_at_its_barb_mm", k.barb_room(), k.barb_room()["bent_at_the_end_of_the_barb_nearest_the_root_mm"] > k.barb_room()["needed_mm"])
    res["estimated"] = dict(tongue_strain_once_pct=round(k.tongue_strain_pct(), 2), cover_snap_strain_once_pct_from_plate_24=3.17,
                            note="Simple beam estimates. Plate 24's cover snap strain (about 3.2 %) was estimated for PETG; PLA Tough+ is stiffer and may whiten or crack there.")
    res["size_mm"] = dict(cap=[round(k.X1 - k.X0, 2), K["capLong"], K["capThick"]], cap_top_with_ribs=round(k.Z1 + K["ribHigh"], 2), along_the_rim=round(k5.END - k5.START, 2), beyond_the_5_mm_rim=round(k5.EDGE - k5.WALL - 5, 2))
    save(flat(k.button(0), True), "button")
    save(flat(k.cap(0)), "cap")
    (HERE/"data/cap6.json").write_text(json.dumps(res, indent=2) + "\n", newline="\n")
    assert all(v["passed"] for v in res["checks"].values())

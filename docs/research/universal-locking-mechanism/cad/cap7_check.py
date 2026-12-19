"""Checks for plate 27 (cart7.py, cap7.py): the closed glued-in cover, the deeper click and the thicker solid cap. Calculated from nominal CAD, mm and mm3.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/cap7_check.py
"""
import json

import cadquery as cq
import trimesh

import cart7 as k5
import cap7 as k

from parts import GAP, HERE, V, WALL, box, vol
from side_plate import flat

K = k.K
o, h = k.Y_OPEN, k.Y_SHUT
res = dict(note="Calculated from the nominal CAD. Nothing printed.", checks={})


def edge():
    return box(GAP, WALL, -12, 12, 0, 8).fuse(box(GAP, WALL+5, -12, 12, 0, 2.5), k5.body()).cut(*k5.cuts()).clean()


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
    path = HERE/"coupons"/f"coupon27-{name}.stl"
    cq.exporters.export(part, str(path), tolerance=.01, angularTolerance=.1)
    m = trimesh.load(path)
    b = part.BoundingBox()
    require(f"{name}_one_valid_solid_closed_mesh_size_mm", [round(b.xlen, 2), round(b.ylen, 2), round(b.zlen, 2)], part.isValid() and len(part.Solids()) == 1 and m.is_volume and m.body_count == 1)


if __name__ == "__main__":
    c, cv, plain = edge(), k5.cover(), k5.cover(click=False)
    steps = [o + i*k.STROKE/16 for i in range(17)]
    clear("cap_on_the_post_glue_gap", [(k.cap(s), k.button(s)) for s in (o, 0, h)], K["glueGap"])
    clear("cap_over_the_cutter", [(k.cap(s), c) for s in steps], .2)
    clear("cap_over_the_cover", [(k.cap(s), cv) for s in steps], .2)
    clear("cap_over_the_bolt", [(k.cap(s), k.bolt(s)) for s in steps])
    clear("button_in_the_cutter", [(k.button(s), c) for s in steps])
    clear("button_and_bolt", [(k.button(s), k.bolt(s)) for s in steps])
    clear("closed_cover_sits_on_the_floor", [(cv, c)])
    clear("closed_cover_side_gap_lifted_0_2", [(cv.translate(V(0, 0, .2)), c)], .1)
    clear("cover_and_bolt", [(cv, k.bolt(s)) for s in steps])
    require("cover_one_closed_solid", len(cv.Solids()), cv.isValid() and len(cv.Solids()) == 1)
    clicks = [vol(k.button(s), cv) for s in steps]
    clear("button_in_the_cover_except_the_click", [(k.button(s), plain) for s in steps])
    require("only_the_click_presses_mm3", [round(x, 3) for x in clicks], clicks[0] < 1e-7 and clicks[-1] < 1e-7)
    clear("cover_and_button_go_in_over_the_bolt", [(k5.cover(k5.K["flex"]).fuse(k.button(0)).translate(V(0, 0, d)), c.fuse(k.bolt(0))) for d in (0, .5, 1, 2, 4)])
    clear("cap_lowered_onto_the_post", [(k.cap(0).translate(V(0, 0, d)), k.button(0).fuse(cv).fuse(c)) for d in (0, .1, .3, .6, 1, 2)])
    holds("cap_drives_the_post_pushed_0_15_mm3", [(k.cap(s).translate(V(0, d, 0)), k.button(s)) for s in (o, h) for d in (-.15, .15)])
    holds("cap_pressed_down_0_15_rests_on_the_shoulder_mm3", [(k.cap(s).translate(V(0, 0, -.15)), k.button(s)) for s in (o, h)])
    clear("cap_pressed_down_0_15_clear_of_the_cover", [(k.cap(s).translate(V(0, 0, -.15)), cv) for s in (o, h)])
    yb = [(k.cap(s).BoundingBox().ymin, k.cap(s).BoundingBox().ymax) for s in (o, h)]
    require("cap_within_the_housing_along_the_rim_mm", dict(cap=[round(yb[0][0], 2), round(yb[1][1], 2)], housing=[round(k5.START, 2), round(k5.END, 2)]), yb[0][0] > k5.START and yb[1][1] < k5.END)
    res["glue_area_mm2"] = round(2*K["post"]*0 + (K["post"]*(k.FRONT - k.BACK)) + 2*(K["socket"] - K["glueGap"])*(K["post"] + k.FRONT - k.BACK), 1)
    res["click"] = dict(bump_into_notch_after_gap_mm=round(k5.K["bump"] - k5.K["gap"], 2), plate_24_mm=0.13, plate_17_mm=0.3, click_estimate_E2000=k5.click(), plate_24_same_beam=k5.click(bump=.23))
    res["size_mm"] = dict(cap=[round(k.X1 - k.X0, 2), K["capLong"], K["capThick"]], cap_top_with_ribs=round(k.Z1 + K["ribHigh"], 2), along_the_rim=round(k5.END - k5.START, 2), cover=[round(k5.CX1 - k5.CX0, 2), round(k5.CY1 - k5.CY0, 2)], beyond_the_5_mm_rim=round(k5.EDGE - k5.WALL - 5, 2))
    save(flat(k.button(0), True), "button")
    save(flat(k.cap(0)), "cap")
    save(flat(cv), "cover")
    save(flat(c.fuse(c.translate(V(0, 24, 0))).clean()), "rim")
    (HERE/"data/cap7.json").write_text(json.dumps(res, indent=2) + "\n", newline="\n")
    assert all(v["passed"] for v in res["checks"].values())

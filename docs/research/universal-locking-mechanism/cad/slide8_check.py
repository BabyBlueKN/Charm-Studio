"""Checks for plate 29 (slide8.py), next to plate 27. Calculated from the nominal CAD. Writes data/slide8.json and coupons/coupon29-*.stl.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/slide8_check.py
"""
import json

import cadquery as cq
import trimesh

from parts import GAP, HERE, V, WALL, box, vol
from side_plate import flat
from slide8 import C, K, KC, S, click, new, old

res = dict(note="Calculated from the nominal CAD. Nothing printed.", checks={})
o, h = S.Y_OPEN, S.Y_SHUT


def edge(m):
    return box(GAP, WALL, -12, 12, 0, 8).fuse(box(GAP, WALL + 5, -12, 12, 0, 2.5), m.s.body()).cut(*m.s.cuts()).clean()


def require(name, value, ok):
    res["checks"][name] = dict(value=value, passed=bool(ok))
    print("PASS" if ok else "FAIL", name, value, flush=True)


def clear(name, pairs, least=0.0):
    v, d = max(vol(a, b) for a, b in pairs), min(a.distance(b) for a, b in pairs)
    require(name, dict(max_mm3=round(v, 4), min_mm=round(d, 3)), v < 1e-6 and d >= least - 1e-6)


def save(part, name):
    path, b = HERE/"coupons"/f"coupon29-{name}.stl", part.BoundingBox()
    cq.exporters.export(cq.Workplane(obj=part), str(path), tolerance=.01, angularTolerance=.1)
    m = trimesh.load(path)
    require(f"{name}_one_closed_solid_size_mm", [round(b.xlen, 2), round(b.ylen, 2), round(b.zlen, 2)], part.isValid() and len(part.Solids()) == 1 and m.is_volume and m.body_count == 1)


def size(m, top):
    return dict(cap_top_above_the_rim_face=round(top, 2), along_the_rim=round(m.s.END - m.s.START, 2), beyond_the_5_mm_rim=round(m.s.EDGE - WALL - 5, 2), cover=[round(m.s.CX1 - m.s.CX0, 2), round(m.s.CY1 - m.s.CY0, 2), round(m.s.ZT - m.s.ZF, 2)])


if __name__ == "__main__":
    c, cv, plain = edge(new), S.cover(), S.cover(click=False)
    steps = [o + i*S.STROKE/16 for i in range(17)]
    b = {s: C.button(s) for s in steps}
    clear("button_in_the_cutter", [(b[s], c) for s in steps])
    clear("button_and_bolt", [(b[s], S.bolt(s)) for s in steps])
    clear("bolt_in_the_cutter", [(S.bolt(s), c) for s in steps])
    clear("cover_and_bolt", [(cv, S.bolt(s)) for s in steps])
    clear("button_in_the_cover_except_the_click", [(b[s], plain) for s in steps], .05)
    clear("cover_in_its_pocket", [(cv, c)])
    clear("cover_side_gap_lifted_0_2", [(cv.translate(V(0, 0, .2)), c)], .1)
    clear("cap_over_the_cutter_and_cover", [(C.cap(s), x) for s in steps for x in (c, cv)], .2)
    clear("cap_on_the_post_glue_gap", [(C.cap(s), b[s]) for s in (o, h)], .05)
    clear("cap_lowered_onto_the_post", [(C.cap(steps[8]).translate(V(0, 0, d)), x) for d in (.1, .6, 1.2, 2) for x in (b[steps[8]], cv, c)])
    # the spring's bump against the button: how deep it is pressed, in every place
    tip, press = S.BM0 - K["bump"], []
    for s in steps:
        slice_ = b[s].intersect(box(S.FL1 - .8, S.FL1 + 1, S.YB - .02, S.YB + .02, S.ZF + .3, S.ZF + .5))
        press.append(round(max(0.0, slice_.BoundingBox().xmax - tip), 3))
    require("spring_pressed_mm_from_open_to_shut", press, abs(press[0] - .05) < .02 and abs(press[-1] - .05) < .02 and max(press) > .29 and max(press[6:11]) == 0)
    v = [round(vol(C.button(s), plain), 3) for s in (o - .3, h + .3)]
    require("solid_stop_at_both_ends_mm3_when_pushed_0_3_too_far", v, min(v) > .5)
    v = round(vol(b[steps[8]].translate(V(0, 0, .4)), plain), 3)
    require("button_cannot_be_pulled_out_lifted_0_4_mm3", v, v > .5)
    v = round(vol(b[steps[8]].translate(V(-.1, 0, .4)), plain), 3)
    require("same_with_the_button_to_one_side_mm3", v, v > .5)
    clear("cover_and_button_go_in_over_the_bolt", [(cv.fuse(C.button(0)).translate(V(0, 0, d)), c.fuse(S.bolt(0))) for d in (0, .5, 1, 2, 4)])
    open_nose = S.bolt(o).BoundingBox().xmin
    require("open_nose_behind_the_cutters_inner_face_mm", round(open_nose - GAP, 2), open_nose > GAP)
    require("shut_nose_in_the_stamp_mm", round(-S.bolt(h).BoundingBox().xmin, 2), True)
    res["click"] = dict(plate_26=old.s.click(bump=.23), plate_27=click(old, old.s.K["bump"] - old.s.g, 0), plate_29=click(new, K["bump"] - S.g, K["bump"] - S.g - K["click"]))
    res["click"]["if_the_gap_prints_0_1_wider"] = dict(plate_27=round(old.s.K["bump"] - old.s.g - .1, 2), plate_29=round(min(K["click"], K["bump"] - S.g - .1), 2))
    res["drive_push_per_N_mu_0_35"] = dict(plate_27=old.s.drive(.35), plate_29=S.drive(.35))
    res["size_mm"] = dict(plate_27=size(old, old.c.Z1 + old.c.K["ribHigh"]), plate_29=size(new, C.Z1))
    save(flat(C.button(0), True), "button")
    save(flat(C.cap(0)), "cap")
    save(flat(cv), "cover")
    save(flat(c.fuse(c.translate(V(0, 24, 0))).clean()), "rim")
    print(json.dumps({k: res[k] for k in ("click", "drive_push_per_N_mu_0_35", "size_mm")}, indent=1))
    (HERE/"data/slide8.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    assert all(v["passed"] for v in res["checks"].values())

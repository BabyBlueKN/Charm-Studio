"""Checks of the second slide with a snap-in cover (plate 18) on a straight piece of cutter. Writes data/cartridge2.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/cart2_check.py
"""
import json

import bind
import cart2 as k
import sideslide as old
from parts import GAP, HERE, HOME, V, WALL, box, slab, vol
from thumb import notch

STAMP = box(-14, 0, -18, 18, 0, 4).cut(notch()).translate(V(0, 0, HOME))
BORE = box(-20, GAP, -30, 30, -9, 30)


def edge(height=17.0):
    site = dict(p=(0, 0), angle=0, house=k.house_plan())
    rim = old.rim_plan([(-40, -60), (WALL + 5, -60), (WALL + 5, 60), (-40, 60)], [site])
    s = box(GAP, WALL, -18, 26, 0, height).fuse(box(GAP, WALL + 5, -18, 26, 0, 2.5), slab(rim, 0, 2.5).intersect(box(GAP, 30, -18, 26, 0, 9)), k.body())
    for c in k.cuts():
        s = s.cut(c)
    return s.clean()


def check():
    c, cover, bare = edge(), k.cover(), k.cover(barbs=False)
    one, R = lambda s: bool(s.isValid() and len(s.Solids()) == 1), lambda v, n=3: round(v, n)
    o, h = k.Y_OPEN, k.Y_SHUT
    steps = [o + k.STROKE*i/8 for i in range(9)]
    mv = lambda s, d, n: s.translate(V(*[n*q for q in d]))
    D = dict(outwards=(1, 0, 0), inwards=(-1, 0, 0), to_the_hand=(0, 0, -1), to_the_blade=(0, 0, 1), to_open=(0, -1, 0), to_shut=(0, 1, 0))
    fixed = c.fuse(cover)
    rib = lambda s: k.button(s).intersect(box(-20, 30, -30, 30, 0, k.ZB - .01))
    res = dict(note="Calculated from the CAD, rigid. Nothing printed. Steps go from open to shut.", one_solid=dict(cutter=one(c), bolt=one(k.bolt()), button=one(k.button()), cover=one(cover)),
               cover_in_cutter_mm3=R(vol(cover, c)),
               bolt_in_cutter_or_cover_mm3=[R(vol(k.bolt(s), fixed)) for s in steps], button_in_cutter_mm3=[R(vol(k.button(s), c)) for s in steps],
               button_in_cover_only_where_the_bump_presses_mm3=[R(vol(k.button(s), cover)) for s in steps], button_in_bolt_mm3=[R(vol(k.button(s), k.bolt(s))) for s in steps],
               in_stamp_mm3=[R(vol(k.bolt(s).fuse(k.button(s)), STAMP)) for s in steps], in_the_opening_when_open_mm3=R(vol(k.bolt(o).fuse(k.button(o)), BORE)), bite_in_the_stamp_mm=R(-k.TIP, 2),
               rib_to_the_cutter_mm=[R(rib(s).distance(c.intersect(box(-20, 30, -30, 30, k.K["grooveFloor"] + .02, 30))), 2) for s in (o, 0, h)],
               bolt_goes_in_from_the_inside_mm3=[R(vol(k.bolt(h).translate(V(-d, 0, 0)), c)) for d in (0, 3, 6, 9, 12)], loose_bolt_goes_in_mm3=[R(vol(k.bolt(h, .05).translate(V(-d, 0, 0)), c)) for d in (0, 6, 12)], room_in_the_window_mm=dict(nose_above_and_below=R(k.K["winGap"], 2), body_above_and_below=R((k.K["high"] - k.LO + 2*k.K["winGap"] - k.TOP + k.K["bodyLow"])/2, 2), each_side=k.K["side"]),
               button_goes_into_the_cover_from_below_mm3={n: [R(vol(k.button(s).translate(V(0, 0, -d)), cover)) for d in (0, .3, .6, 1, 2, 4)] for n, s in (("open", o), ("shut", h))},
               cover_with_button_goes_in_arms_bent_mm3=[R(vol(bare.fuse(k.button(o)).translate(k.way(d)), c.fuse(k.bolt(o)))) for d in (0, .3, .6, 1, 2, 3, 5)],
               with_the_barbs_only_they_meet_the_cutter_mm3=[R(vol(cover.translate(k.way(d)), c)) for d in (0, .3, .6, 1, 2, 3, 5)],
               button_pulled_0_4_mm3={n: {m: R(vol(mv(k.button(s), d, .4), fixed), 2) for m, d in D.items()} for n, s in (("open", o), ("shut", h))},
               cover_lifted_0_3_mm3=R(vol(cover.translate(V(0, 0, .3)), c), 2), cover_pulled_0_3_along_the_rim_mm3=[R(vol(cover.translate(V(0, d, 0)), c), 2) for d in (-.3, .3)],
               bolt_pushed_0_4_mm3={n: {m: R(vol(mv(k.bolt(s), d, .4), fixed.fuse(k.button(s))), 2) for m, d in D.items() if m not in ("to_open", "to_shut")} for n, s in (("open", o), ("shut", h))},
               stop_areas_mm2={n: R((vol(k.button(a), fixed) - vol(k.button(b), fixed))/.1, 1) for n, a, b in (("towards_shut", h + .3, h + .2), ("towards_open", o - .3, o - .2))},
               stamp_lifted_0_8_mm3=[R(vol(k.bolt(h), STAMP.translate(V(0, 0, z))), 2) for z in (-.8, .8)],
               bolt_drawn_back_turned_by_degrees_mm3={str(d): R(vol(k.bolt(o).rotate(V(3, 0, 0), V(3, 0, 1), d), c)) for d in (-2, -1, 1, 2)},
               push_on_the_button_per_N_at_the_nose={str(m): k.drive(m) for m in (.15, .25, .35, .45)},
               drive_starts_to_give_N_estimated=k.rib_holds(), bolt_wall_behind_the_groove_gives_N_estimated=k.web_holds(),
               cover_end_wall_gives_N_estimated=k.stop_holds(), cover_snaps_in_estimated=k.snap_in(), click_estimated=k.click(),
               overlaps_mm=dict(button_under_each_ledge=k.K["ledge"], barb_under_its_notch=R(k.K["barb"] - k.g, 2)),
               size_mm=dict(button=[R(k.FRONT - k.BACK, 1), R(k.FL1 - k.FL0, 2)], cover=[R(k.CX1 - k.CX0, 2), R(k.CY1 - k.CY0, 2), R(k.ZT - k.ZF, 2)], bolt=[R(k.TAIL - k.TIP, 2), 2*k.N, R(k.TOP - k.K["bodyLow"], 2)],
                            button_travel=R(k.STROKE, 2), bolt_travel=k.K["travel"], beyond_the_5_mm_rim=R(k.EDGE - WALL - 5, 2), along_the_rim=R(k.END - k.START, 1), button_stands_out=R(k.K["bottom"] - k.ZT, 1),
                            window=[R(2*k.SN, 2), R(k.K["high"] - k.LO + 2*k.K["winGap"], 2)]))
    pc, pb = k.press_cover(), k.press_cover(False)
    pfix = c.fuse(pc)
    mid = steps[1:-1]
    res["press"] = dict(note="The press-to-unlock button in its own cover; same cutter and bolt. Rigid: the arm is bent by `pressed`.",
                        one_solid=dict(button=one(k.press_button()), cover=one(pc)), cover_in_cutter_mm3=R(vol(pc, c)),
                        at_the_ends_tooth_in_its_notch_mm3=[R(vol(k.press_button(s), pfix)) for s in (o, h)],
                        between_unpressed_only_the_tooth_meets_the_ledge_mm3=[R(vol(k.press_button(s), pfix)) for s in mid],
                        between_pressed_0_5_mm3=[R(vol(k.pressed(s, .5), pfix)) for s in mid], pressed_at_the_ends_mm3=[R(vol(k.pressed(s, .5), pfix)) for s in (o, h)],
                        pressed_arm_over_the_bolt_mm3=[R(vol(k.pressed(s, .5), k.bolt(s))) for s in steps], button_in_bolt_mm3=[R(vol(k.press_button(s), k.bolt(s))) for s in steps],
                        locked_pushed_0_3_along_the_rim_mm3={n: [R(vol(k.press_button(s + d), pfix), 2) for d in (-.3, .3)] for n, s in (("open", o), ("shut", h))},
                        button_pulled_0_4_mm3={n: {m: R(vol(mv(k.press_button(s), d, .4), pfix), 2) for m, d in D.items() if m in ("to_the_hand", "to_the_blade", "outwards", "inwards")} for n, s in (("open", o), ("shut", h))},
                        button_goes_into_the_cover_from_below_mm3=[R(vol(k.press_button(o).translate(V(0, 0, -d)), pc)) for d in (0, .3, .6, 1, 2, 4)],
                        cover_with_button_goes_in_mm3=[R(vol(pb.fuse(k.press_button(o)).translate(k.way(d)), c.fuse(k.bolt(o)))) for d in (0, .3, .6, 1, 2, 3, 5)],
                        rib_to_the_cutter_mm=[R(k.press_button(s).intersect(box(-20, 30, -30, 30, 0, k.ZB - .01)).distance(c.intersect(box(-20, 30, -30, 30, k.K["grooveFloor"] + .02, 30))), 2) for s in (o, 0, h)],
                        unlock_estimated=k.unlock(), size_mm=dict(button=[R(k.FRONT - k.BACK, 1), R(k.AX1 - k.FL0, 2)], pad_above_the_grip=k.B["padUp"], tooth=k.B["tooth"]))
    for a, b in res.items():
        print(a, json.dumps(b))
    (HERE/"data/cartridge2.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")


if __name__ == "__main__":
    check()

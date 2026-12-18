"""Checks of plate 19, the slide with a rigid snap-in cover (cart3.py) on a straight piece of cutter. Writes data/cartridge4.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/cart3_check.py
"""
import json
import math

import bind
import cart4 as k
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


def bent_ends():
    """Both end walls, each turned about its root at the blade's rail so that its free end moves in by its_free_end_mm."""
    a = math.degrees(math.atan(k.snap_in()["its_free_end_mm"]/(k.TIP_X - k.BR)))
    w = lambda y0, y1: box(k.BR, k.TIP_X, y0, y1, k.ZF, k.WALL_TOP)
    return w(k.CY0, k.A0).rotate(V(k.BR, k.A0, 0), V(k.BR, k.A0, 1), a).fuse(w(k.B0, k.CY1).rotate(V(k.BR, k.B0, 0), V(k.BR, k.B0, 1), -a))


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
               bolt_goes_in_from_the_inside_mm3=[R(vol(k.bolt(h).translate(V(-d, 0, 0)), c)) for d in (0, 3, 6, 9, 12)], loose_bolt_goes_in_mm3=[R(vol(k.bolt(h, .05).translate(V(-d, 0, 0)), c)) for d in (0, 6, 12)],
               end_walls_bent_in_with_the_button_in_the_middle_mm3=R(vol(bent_ends(), k.button(0).fuse(cover.cut(box(k.BR, k.TIP_X + .01, k.CY0 - 1, k.A0 + .001, k.ZF - .01, k.WALL_TOP + .01)).cut(box(k.BR, k.TIP_X + .01, k.B0 - .001, k.CY1 + 1, k.ZF - .01, k.WALL_TOP + .01))))),
               end_walls_cannot_bend_in_with_the_button_at_its_end_mm3={n: R(vol(bent_ends(), k.button(s))) for n, s in (("open", o), ("shut", h))},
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
               size_mm=dict(button=[R(k.FRONT - k.BACK, 1), R(k.FL1 - k.FL0, 2)], cover=[R(k.CX1 - k.CX0, 2), R(k.CY1 - k.CY0, 2), R(k.ZT - k.ZF, 2)], bolt=[R(k.TAIL - k.TIP, 2), 2*k.N, R(k.TOP - k.LO, 2)],
                            button_travel=R(k.STROKE, 2), bolt_travel=k.K["travel"], beyond_the_5_mm_rim=R(k.EDGE - WALL - 5, 2), along_the_rim=R(k.END - k.START, 1), button_stands_out=R(k.K["bottom"] - k.ZT, 1),
                            window=[R(2*(k.N + k.K["side"]), 2), R(k.TOP + .14 - k.K["roof"], 2)]))
    for a, b in res.items():
        print(a, json.dumps(b))
    (HERE/"data/cartridge4.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")


if __name__ == "__main__":
    check()

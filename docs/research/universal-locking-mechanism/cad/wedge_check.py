"""Checks of the wedge slide (plate 16) on a straight piece of cutter. Writes data/wedge.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/wedge_check.py
"""
import json

import bind
import sideslide as old
import wedgeslide as k
from parts import GAP, HERE, HOME, V, WALL, box, slab, vol
from thumb import notch

STAMP = box(-14, 0, -18, 18, 0, 4).cut(notch()).translate(V(0, 0, HOME))
BORE = box(-20, GAP, -30, 30, -9, 30)


def edge(height=17.0, counter=False):
    site = dict(p=(0, 0), angle=0, house=k.house_plan())
    rim = old.rim_plan([(-40, -60), (WALL + 5, -60), (WALL + 5, 60), (-40, 60)], [site])
    s = box(GAP, WALL, -18, 26, 0, height).fuse(box(GAP, WALL + 5, -18, 26, 0, 2.5), slab(rim, 0, 2.5).intersect(box(GAP, 30, -18, 26, 0, 9)), k.body())
    for c in k.cuts(counter):
        s = s.cut(c)
    return s.clean()


def room():
    """The least distance, mm, from what hangs under the button (rib or pin) to the housing beside it: in place, and on the way in."""
    c, under = edge(), box(-20, 30, -30, 30, 0, k.ZB - .01)
    side, part = c.intersect(box(-20, 30, -30, 30, k.K["grooveFloor"] + .02, 30)), lambda s: k.button(s, bump=False, barb=False).intersect(under)
    return dict(in_place=[round(part(s).distance(side), 2) for s in (k.Y_OPEN, 0, k.Y_SHUT)], on_the_way_in=[round(part(k.Y_SHUT).translate(k.way(d)).distance(side), 2) for d in (.2, .6, 1, 1.5, 2, 2.5)])


def check():
    bolt, button = k.bolt, k.button
    c, one, R = edge(), lambda s: bool(s.isValid() and len(s.Solids()) == 1), lambda v, n=3: round(v, n)
    o, h = k.Y_OPEN, k.Y_SHUT
    steps = [o + k.STROKE*i/8 for i in range(9)]
    mv = lambda s, d, n: s.translate(V(*[n*q for q in d]))
    D = dict(outwards=(1, 0, 0), inwards=(-1, 0, 0), to_the_hand=(0, 0, -1), to_the_blade=(0, 0, 1))
    free, up = lambda s: button(s, bump=False, barb=False), lambda s, d: button(s).translate(V(0, 0, d))
    res = dict(note="Calculated from the CAD, rigid. Nothing printed. Steps go from open to shut.", one_solid=[one(x) for x in (c, bolt(), button())],
               bolt_in_cutter_mm3=[R(vol(bolt(s), c)) for s in steps], button_in_cutter_without_its_spring_parts_mm3=[R(vol(free(s), c)) for s in steps], leaf_presses_lightly_mm3=[R(vol(button(s, bump=False), c)) for s in steps], bump_over_the_hill_mm3=[R(vol(button(s), c)) for s in steps],
               button_in_bolt_mm3=[R(vol(button(s), bolt(s))) for s in steps], in_stamp_mm3=[R(vol(bolt(s).fuse(button(s)), STAMP)) for s in steps],
               in_the_opening_when_open_mm3=R(vol(bolt(o).fuse(button(o)), BORE)), bite_in_the_stamp_mm=R(-k.TIP, 2),
               bolt_goes_in_first_mm3=[R(vol(bolt(h).translate(V(-d, 0, 0)), c)) for d in (0, 3, 6, 9, 12)], then_the_button_goes_in_leaf_bent_mm3=[R(vol(button(h, bump=False, barb=False).translate(k.way(d)), c.fuse(bolt(h).translate(V(k.way(d).x, 0, 0))))) for d in (0, .06, .12, .2, .35, .6, 1, 2, 4)],
               rib_to_the_housing_mm=room(),
               bolt_drawn_back_turned_by_degrees_mm3={str(d): R(vol(bolt(o).rotate(V(3, 0, 0), V(3, 0, 1), d), c)) for d in (-3, -2, -1, 1, 2, 3)},
               button_lifted_0_5_mm3=[R(vol(up(s, .5), c), 2) for s in steps],
               button_lifted_0_5_and_moved_out_by_mm3={str(x): R(vol(button(h).translate(V(x, 0, .5)), c), 2) for x in (-.1, 0, .1, .2, .3, .4)},
               button_can_move_outwards_against_the_spring_mm=R(k.OUT + k.K["gap"] - k.FACE, 2),
               button_pulled_0_5_mm3={n: {m: R(vol(mv(button(s), d, .5), c), 2) for m, d in D.items()} for n, s in (("open", o), ("shut", h))},
               bolt_pushed_0_4_mm3={n: {m: R(vol(mv(bolt(s), d, .4), c.fuse(button(s))), 2) for m, d in D.items()} for n, s in (("open", o), ("shut", h))},
               button_pressed_down_0_1_mm3=[R(vol(button(s).translate(V(0, 0, -.1)), c), 2) for s in (o, 0, h)],
               button_tipped_1_degree_mm3={str(d): R(vol(button(0).rotate(V(5, 0, k.ZB), V(5, 1, k.ZB), d), c), 2) for d in (-1, 1)},
               feet_overlap_with_the_ledges_seen_from_above_mm=dict(blade=R(k.IN - k.K["gap"] - k.FI, 2), rim_at_the_tip=R(k.FO - k.OUT - k.K["gap"], 2)),
               stop_areas_mm2={n: R((vol(button(a), c) - vol(button(b), c))/.1, 1) for n, a, b in (("towards_shut", h + .3, h + .2), ("towards_open", o - .3, o - .2))},
               stamp_lifted_0_8_mm3=[R(vol(bolt(h), STAMP.translate(V(0, 0, z))), 2) for z in (-.8, .8)],
               push_on_the_button_per_N_at_the_nose={str(m): dict(plate_13=bind.plate13(m), now=k.drive(m)) for m in (.15, .2, .25, .3, .35, .4, .45)},
               bolt_pushed_back_slides_at_N={str(m): k.pushed_back(m) for m in (.15, .2, .25, .3, .35)},
               drive_starts_to_give_N_estimated=k.rib_holds(),
               bolt_wall_behind_the_groove_gives_N_estimated=k.web_holds(),
               end_wall_starts_to_give_N_estimated=k.wall_holds(), snap_in_estimated={n: k.snap(t) for n, t in k.LEAVES.items()},
               with_the_counter_chamfer=dict(one_solid=one(edge(counter=True)), away_mm3=R(c.Volume() - edge(counter=True).Volume(), 2)),
               click_calculated={n: k.click(t) for n, t in k.LEAVES.items()},
               size_mm=dict(button=[R(k.FRONT - k.BACK, 1), R(k.FACE - k.IN, 2)], bolt=[R(k.TAIL - k.TIP, 2), 2*k.N, R(k.TOP - k.LO, 2)], button_travel=R(k.STROKE, 2), bolt_travel=k.K["travel"], beyond_the_5_mm_rim=R(k.EDGE - WALL - 5, 2), along_the_rim=R(k.END - k.START, 1), button_stands_out=R(k.K["bottom"] - k.ZT, 1)))
    for a, b in res.items():
        print(a, json.dumps(b))
    (HERE/"data/wedge.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")


if __name__ == "__main__":
    check()

"""Checks of the sideways slide on a straight piece of cutter: the movement, the way in, what holds it. Writes data/side.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/side_check.py
"""
import json

import sideslide as k
from parts import GAP, HERE, HOME, V, WALL, box, slab, vol
from thumb import notch

STAMP = box(-14, 0, -18, 18, 0, 4).cut(notch()).translate(V(0, 0, HOME))
BORE = box(-20, GAP, -30, 30, -9, 30)


def edge(height=17.0):
    s = box(GAP, WALL, -18, 24, 0, height).fuse(box(GAP, WALL + 5, -18, 24, 0, 2.5), slab(k.rim_plan([(-40, -60), (WALL + 5, -60), (WALL + 5, 60), (-40, 60)], [dict(p=(0, 0), angle=0)]), 0, 2.5).intersect(box(GAP, 30, -18, 24, 0, 9)), k.body())
    for c in k.cuts():
        s = s.cut(c)
    return s.clean()


if __name__ == "__main__":
    c, one = edge(), lambda s: bool(s.isValid() and len(s.Solids()) == 1)
    steps = [k.Y_OPEN + k.STROKE*i/8 for i in range(9)]
    o, h = k.Y_OPEN, k.Y_SHUT
    R = lambda v, n=3: round(v, n)
    mv = lambda s, d, n: s.translate(V(*[n*q for q in d]))
    D = dict(outwards=(1, 0, 0), inwards=(-1, 0, 0), to_the_hand=(0, 0, -1), to_the_blade=(0, 0, 1))
    free = lambda s: k.button(s, squeezed=True)
    res = dict(note="Calculated from the CAD, rigid. Nothing printed. Steps go from open to shut.", one_solid=[one(x) for x in (c, k.bolt(), k.button())],
               bolt_in_cutter_mm3=[R(vol(k.bolt(s), c)) for s in steps], button_in_cutter_without_barb_mm3=[R(vol(free(s), c)) for s in steps], barb_over_the_hill_mm3=[R(vol(k.button(s), c)) for s in steps],
               button_in_bolt_mm3=[R(vol(k.button(s), k.bolt(s))) for s in steps], in_stamp_mm3=[R(vol(k.bolt(s).fuse(k.button(s)), STAMP)) for s in steps],
               in_the_opening_when_open_mm3=R(vol(k.bolt(o).fuse(k.button(o)), BORE)), bite_in_the_stamp_mm=R(-k.TIP, 2),
               bolt_goes_in_first_mm3=[R(vol(k.bolt(h).translate(V(-d, 0, 0)), c)) for d in (0, 3, 6, 9, 12)], then_the_button_mm3=[R(vol(free(h).translate(V(0, d, 0)), c.fuse(k.bolt(h)))) for d in (0, 1, 3, 5, 7, 9)],
               button_pulled_0_5_mm3={n: {m: R(vol(mv(k.button(s), d, .5), c), 2) for m, d in D.items()} for n, s in (("open", o), ("shut", h))},
               pushed_past_open_0_1_mm3=dict(on_the_housing=R(vol(k.button(o - .1), c), 3), on_the_bolt=R(vol(k.button(o - .1), k.bolt(o)), 3)), catch_area_mm2=R((vol(k.button(h + .3), c) - vol(k.button(h + .2), c))/.1, 2), housing_end_area_mm2=R((vol(k.button(o - .3), c) - vol(k.button(o - .2), c))/.1, 2),
               bolt_pushed_0_4_mm3={n: {m: R(vol(mv(k.bolt(s), d, .4), c.fuse(k.button(s))), 2) for m, d in D.items()} for n, s in (("open", o), ("shut", h))},
               stamp_lifted_0_8_mm3=[R(vol(k.bolt(h), STAMP.translate(V(0, 0, z))), 2) for z in (-.8, .8)],
               click_calculated={n: k.click(t) for n, t in (("soft", .65), ("normal", .75), ("firm", .85))},
               size_mm=dict(button=[R(2*k.K["half"], 1), R(k.LEAF_X - k.K["inner"] - k.K["slant"], 2)], button_travel=R(k.STROKE, 2), bolt_travel=k.K["travel"], beyond_the_5_mm_rim=R(k.K["edge"] - WALL - 5, 2), along_the_rim=R(k.K["earTo"] - k.K["earFrom"], 1), button_stands_out=R(k.K["bottom"] - k.ZT, 1)))
    print(json.dumps(res, indent=0))
    (HERE/"data/side.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")

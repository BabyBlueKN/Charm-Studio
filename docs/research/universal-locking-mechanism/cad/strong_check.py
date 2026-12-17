"""Checks of the stronger sideways slide on a straight piece of cutter. Writes data/strong.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/strong_check.py
"""
import json
import math

import sideslide as old
import strongslide as k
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


if __name__ == "__main__":
    c, one, R = edge(), lambda s: bool(s.isValid() and len(s.Solids()) == 1), lambda v, n=3: round(v, n)
    o, h = k.Y_OPEN, k.Y_SHUT
    steps = [o + k.STROKE*i/8 for i in range(9)]
    mv = lambda s, d, n: s.translate(V(*[n*q for q in d]))
    D = dict(outwards=(1, 0, 0), inwards=(-1, 0, 0), to_the_hand=(0, 0, -1), to_the_blade=(0, 0, 1))
    free, up = lambda s: k.button(s, bump=False), lambda s, d: k.button(s).translate(V(0, 0, d))
    old_pin = [(.8*math.cos(t*math.pi/30), .8*math.sin(t*math.pi/30)) for t in range(60)]
    res = dict(note="Calculated from the CAD, rigid. Nothing printed. Steps go from open to shut.", one_solid=[one(x) for x in (c, k.bolt(), k.button())],
               bolt_in_cutter_mm3=[R(vol(k.bolt(s), c)) for s in steps], button_in_cutter_without_bump_mm3=[R(vol(free(s), c)) for s in steps], bump_over_the_hill_mm3=[R(vol(k.button(s), c)) for s in steps],
               button_in_bolt_mm3=[R(vol(k.button(s), k.bolt(s))) for s in steps], in_stamp_mm3=[R(vol(k.bolt(s).fuse(k.button(s)), STAMP)) for s in steps],
               in_the_opening_when_open_mm3=R(vol(k.bolt(o).fuse(k.button(o)), BORE)), bite_in_the_stamp_mm=R(-k.TIP, 2),
               bolt_goes_in_first_mm3=[R(vol(k.bolt(h).translate(V(-d, 0, 0)), c)) for d in (0, 3, 6, 9, 12)], then_the_button_goes_in_leaf_bent_mm3=[R(vol(k.button(h, bump=False, barb=False).translate(k.way(d)), c.fuse(k.bolt(h).translate(V(k.way(d).x, 0, 0))))) for d in (0, .1, .2, .35, .6, 1, 2, 4)],
               button_lifted_0_5_mm3=[R(vol(up(s, .5), c), 2) for s in steps],
               button_lifted_0_5_and_moved_out_by_mm3={str(x): R(vol(k.button(h).translate(V(x, 0, .5)), c), 2) for x in (-.1, 0, .1, .2, .3, .4)},
               without_the_long_foot_moved_out_0_3_mm3=R(vol(k.button(h, bump=False, barb=False).translate(V(.3, 0, 0)), c), 2),
               button_pulled_0_5_mm3={n: {m: R(vol(mv(k.button(s), d, .5), c), 2) for m, d in D.items()} for n, s in (("open", o), ("shut", h))},
               bolt_pushed_0_4_mm3={n: {m: R(vol(mv(k.bolt(s), d, .4), c.fuse(k.button(s))), 2) for m, d in D.items()} for n, s in (("open", o), ("shut", h))},
               stop_areas_mm2={n: R((vol(k.button(a), c) - vol(k.button(b), c))/.1, 1) for n, a, b in (("towards_shut", h + .3, h + .2), ("towards_open", o - .3, o - .2))},
               stamp_lifted_0_8_mm3=[R(vol(k.bolt(h), STAMP.translate(V(0, 0, z))), 2) for z in (-.8, .8)],
               pin_starts_to_give_N_estimated=dict(plate_13=k.pin_holds(old_pin, old.K["slope"], .92), now=k.pin_holds(k.diamond(), k.K["slope"], .7)),
               end_wall_starts_to_give_N_estimated=k.wall_holds(), snap_in_estimated={n: k.snap(t) for n, t in k.LEAVES.items()},
               click_calculated={n: k.click(t) for n, t in k.LEAVES.items()},
               size_mm=dict(button=[R(2*k.H, 1), R(k.OUT - k.IN, 2)], button_travel=R(k.STROKE, 2), bolt_travel=k.K["travel"], beyond_the_5_mm_rim=R(k.EDGE - WALL - 5, 2), along_the_rim=R(k.END - k.START, 1), button_stands_out=R(k.K["bottom"] - k.ZT, 1)))
    for a, b in res.items():
        print(a, json.dumps(b))
    (HERE/"data/strong.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")

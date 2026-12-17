"""Checks of the turn button on a straight piece of cutter: the turn, the way in, what holds it. Writes data/turn.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/turn_check.py
"""
import json
import math

import turnbutton as t
from parts import GAP, HERE, HOME, V, WALL, box, slab, vol

T = t.T
STAMP = box(-12, 0, -16, 16, 0, 4).cut(t.notch()).translate(V(0, 0, HOME))
BORE = box(-20, GAP, -20, 20, -9, 20)


def edge(height=17.0, rim=WALL + 5.0):
    s = box(GAP, WALL, -16, 16, 0, height).fuse(box(GAP, rim, -16, 16, 0, 2.5), slab(t.ear_plan(), 0, 2.5))
    for c in t.cuts() + t.dimples():
        s = s.cut(c)
    return s.clean()


if __name__ == "__main__":
    c, one = edge(), lambda s: bool(s.isValid() and len(s.Solids()) == 1)
    q = math.radians(T["slotDeg"])
    off = lambda s, d: s.translate(V(d*math.cos(q), d*math.sin(q), 0))
    b, free, turns = t.button, lambda a: t.button(a, dot=0), list(range(-45, 91, 15))
    dots = [.15, .25, .35]
    res = dict(note="Calculated from the CAD, rigid. Nothing printed. 0 degrees is shut, 90 open, -45 the way in.", one_solid=[one(c), one(b(0))],
               without_the_dot_mm3=[round(vol(free(a), c), 3) for a in turns], at_rest_mm3={d: [round(vol(b(a, d), c), 3) for a in (0, 90)] for d in dots}, dot_on_the_way_mm3={d: [round(vol(b(a, d), c), 3) for a in turns] for d in dots},
               way_in_mm3=[round(vol(off(b(-45), d), c), 3) for d in range(0, 11)], in_the_opening_when_open_mm3=round(vol(b(90), BORE), 3), in_stamp_mm3=round(max(vol(b(a), STAMP) for a in range(0, 91, 10)), 3),
               pulled_by_mm3={f"{a}_deg": dict(outwards_1=round(vol(off(free(a), 1), c), 2), straight_out_1=round(vol(free(a).translate(V(1, 0, 0)), c), 2), up_0_6=round(vol(free(a).translate(V(0, 0, -.6)), c), 2), down_0_6=round(vol(free(a).translate(V(0, 0, .6)), c), 2)) for a in (-20, 0, 30, 60, 90)},
               bolt_pushed_back_0_4_mm3=round(vol(free(0).translate(V(.4, 0, 0)), c), 2), past_open_mm3={a - 90: round(vol(free(a), c), 2) for a in (95, 100, 110, 130)}, past_shut_with_a_stamp_mm3={-a: round(vol(free(a), STAMP), 2) for a in (-10, -20, -45)}, bolt_moves_back_when_the_knob_turns_20_deg_mm=round(t.REACH*(1 - math.cos(math.radians(20))), 2),
               size_mm=dict(beyond_the_5_mm_rim=round(T["edge"] - WALL - 5, 2), along_the_rim=round(T["tail"] + t.REACH, 1), reach_into_stamp=round(T["reach"] - GAP, 2) + GAP))
    print(json.dumps(res))
    (HERE/"data/turn.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")

"""Checks of the half-turn knob under a cover (knob2.py, plate 21) on a straight piece of cutter. Writes data/knob3.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/knob3_check.py
"""
import json

import knob3 as k
from parts import HERE, V, box, vol
from thumb import notch
from parts import HOME

R = lambda v, n=3: round(v, n)
one = lambda s: s.isValid() and len(s.Solids()) == 1


def check():
    c = k.edge()
    turns = [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5, 180]
    STAMP = box(-14, 0, -18, 18, 0, 4).cut(notch()).translate(V(0, 0, HOME))          # the stamp, its notch cut out (LK-02: was the notch alone)
    cv, cv0, cvn = k.cover(), k.cover(False), k.cover(False, False)
    both = c.fuse(cv0)
    res = dict(note="Calculated from the CAD, rigid. Nothing printed. Turns in degrees, 0 shut, 180 open.",
               one_solid=dict(cutter=one(c), bolt=one(k.bolt()), knob=one(k.knob()), cover=one(cv)),
               cover_in_cutter_mm3=R(vol(cv, c)),
               knob_in_cutter_mm3=[R(vol(k.knob(t), c)) for t in turns], knob_in_cover_without_its_ridges_mm3=[R(vol(k.knob(t), cvn)) for t in turns],
               only_the_ridges_press_mm3=[R(vol(k.knob(t), cv0)) for t in turns],
               bolt_in_cutter_or_cover_mm3=[R(vol(k.bolt(t), both)) for t in turns], knob_in_bolt_mm3=[R(vol(k.knob(t), k.bolt(t))) for t in turns],
               bolt_travel_mm=R(k.drawn_back(180) - k.drawn_back(0), 2),
               bolt_goes_in_from_the_inside_mm3=[R(vol(k.bolt(90).translate(V(-d, 0, 0)), c)) for d in (0, 3, 6, 9, 12)],
               knob_goes_into_the_cover_from_below_mm3=[R(vol(k.knob(0).translate(V(0, 0, -d)), cv)) for d in (0, .5, 1, 2, 3, 5, 9)],
               cover_with_knob_goes_into_the_pocket_without_barbs_mm3=[R(vol(cv0.fuse(k.knob(0)).translate(V(0, 0, d)), c)) for d in (0, .3, 1, 2, 4)],
               cover_and_knob_go_in_over_the_shut_bolt_mm3=[R(vol(cv0.fuse(k.knob(0)).translate(V(0, 0, d)), c.fuse(k.bolt(0)))) for d in (0, .3, 1, 2, 4)],
               cross_knob_mm3=dict(in_cutter=[R(vol(k.knob(t, 'cross'), c)) for t in turns], in_cover_without_ridges=[R(vol(k.knob(t, 'cross'), cvn)) for t in turns], into_the_cover_from_below=[R(vol(k.knob(0, 'cross').translate(V(0, 0, -d)), cv)) for d in (0, .5, 1, 2, 3, 5, 9)]),
               open_nose_to_the_bore_mm=R(k.b.TIP + k.drawn_back(180) - k.GAP, 3),
               knob_lifted_0_3_mm3={str(t): R(vol(k.knob(t).translate(V(0, 0, .3)), cvn)) for t in (0, 90, 180)},
               cover_lifted_0_3_mm3=R(vol(cv.translate(V(0, 0, .3)), c)),
               bolt_pushed_back_turns_the_knob_N_mm_per_N={str(t): k.torque_per_N(t) for t in (0, 5, 45, 90, 175, 180)},
               bolt_in_stamp_at_home_mm3=R(vol(k.bolt(0), STAMP)),
               stamp_lifted_0_8_mm3=[R(vol(k.bolt(0), STAMP.translate(V(0, 0, z))), 2) for z in (-.8, .8)],
               click_estimated=k.click(), cover_snaps_in_estimated=k.snap_in(), pin_gives_N_estimated=k.pin_holds(),
               size_mm=dict(knob=[2*k.RK, R(k.ZT + .1 + k.K["grip"] - k.KB, 2)], cover=[R(k.CX1 - k.CX0, 2), R(k.CY1 - k.CY0, 2), R(k.ZT - k.ZF, 2)],
                            bolt=[R(k.TAIL - k.b.TIP, 2), 2*k.b.N, R(k.b.TOP - k.b.LO, 2)], beyond_the_5_mm_rim=R(k.EDGE - k.WALL - 5, 2),
                            along_the_rim=R(k.END - k.START, 2), housing_top_above_the_rim=R(k.ZT, 2), grip_top=R(k.ZT + .1 + k.K["grip"], 2)))
    for a, b in res.items():
        print(a, json.dumps(b))
    (HERE/"data/knob3.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")


if __name__ == "__main__":
    check()

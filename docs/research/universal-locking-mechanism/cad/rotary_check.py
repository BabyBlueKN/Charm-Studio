"""Checks of the half-turn knob (rotary.py) on a straight piece of cutter. Writes data/rotary.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/rotary_check.py
"""
import json

import rotary as k
from parts import HERE, V, box, vol
from thumb import notch
from parts import HOME

R = lambda v, n=3: round(v, n)
one = lambda s: s.isValid() and len(s.Solids()) == 1


def check():
    c = k.edge()
    turns = [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5, 180]
    STAMP = notch().translate(V(0, 0, HOME))
    res = dict(note="Calculated from the CAD, rigid. Nothing printed. Turns in degrees, 0 shut, 180 open.",
               one_solid=dict(cutter=one(c), bolt=one(k.bolt()), knob=one(k.knob())),
               knob_in_cutter_mm3=[R(vol(k.knob(t, False), c)) for t in turns], only_the_bump_presses_mm3=[R(vol(k.knob(t), c)) for t in turns],
               bolt_in_cutter_mm3=[R(vol(k.bolt(t), c)) for t in turns], knob_in_bolt_mm3=[R(vol(k.knob(t), k.bolt(t))) for t in turns],
               bolt_travel_mm=R(k.drawn_back(180) - k.drawn_back(0), 2),
               bolt_goes_in_from_the_inside_at_mid_mm3=[R(vol(k.bolt(90).translate(V(-d, 0, 0)), c)) for d in (0, 3, 6, 9, 12)],
               knob_goes_in_at_the_release_turn_mm3=[R(vol(k.knob(k.RELEASE, False).translate(V(0, 0, d)), c.fuse(k.bolt(k.RELEASE)))) for d in (0, .3, 1, 3, 8)],
               knob_lifted_0_3_mm3={str(t): R(vol(k.knob(t, False).translate(V(0, 0, .3)), c)) for t in (0, 45, 90, 135, 180, 225, 270, 315)},
               bolt_pushed_back_turns_the_knob_N_mm_per_N={str(t): k.torque_per_N(t) for t in (0, 5, 45, 90, 175, 180)},
               bolt_pushed_0_4_mm3={n: {m: R(vol(k.bolt(t).translate(V(*d)), c.fuse(k.knob(t, False))), 2) for m, d in (("outwards", (.4, 0, 0)), ("inwards", (-.4, 0, 0)), ("to_the_hand", (0, 0, -.4)), ("to_the_blade", (0, 0, .4)))} for n, t in (("shut", 0), ("open", 180))},
               stamp_lifted_0_8_mm3=[R(vol(k.bolt(0), STAMP.translate(V(0, 0, z))), 2) for z in (-.8, .8)],
               click_estimated=k.click(), pin_gives_N_estimated=k.pin_holds(), lugs_shear_N_estimated=k.lugs_hold(),
               size_mm=dict(knob=[2*k.RK, R(k.ZT + k.K["grip"] - k.KB, 2)], bolt=[R(k.TAIL - k.b.TIP, 2), 2*k.b.N, R(k.b.TOP - k.b.LO, 2)], beyond_the_5_mm_rim=R(k.EDGE - k.WALL - 5, 2),
                            along_the_rim=R(k.END - k.START, 2), housing_top_above_the_rim=R(k.ZT, 2), grip_stands_out=k.K["grip"]))
    for a, b in res.items():
        print(a, json.dumps(b))
    (HERE/"data/rotary.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")


if __name__ == "__main__":
    check()

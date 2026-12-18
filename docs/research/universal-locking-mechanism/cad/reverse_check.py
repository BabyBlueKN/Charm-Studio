"""Run with CadQuery. Rigid solids except for explicitly posed click and snap beams."""
import itertools
import json
import math

import reverse as k
from parts import HERE, V, put, vol


def estimates():
    p = k.P
    mu, E = p["friction_estimated"], p["E_MPa_estimated"]
    # Work per mm of input, first order in friction, unit load at output.
    # Two radial slots, two guides reacting to side thrust, one journal carrying
    # both pin loads. Pin sliding speed = sin(theta), load = sec(theta).
    slope = k.T/(2*k.A)
    drive = 1 + 4*mu*slope + 2*mu*k.H/k.A
    def spring(span, t, h, d, fixed, ramp):
        stiffness = (192 if fixed else 3)*E*h*t**3/(12*span**3)
        force = stiffness*d
        return dict(deflection_mm=d, strain_pct=100*(12 if fixed else 1.5)*t*d/span**2,
                    normal_N=force, push_N=force*((ramp+mu)/(1-mu*ramp)+mu if fixed
                                                  else 2*(ramp+mu)/(1-mu*ramp)))
    return dict(E_MPa=E, friction=mu, peak_drive_N_per_N_first_order=drive,
                click=spring(k.RIGHT-k.LEFT, p["beam"], 6.5-k.B, p["bump"]-k.G,
                             True, (p["bump"]+.03)/.6),
                both_hooks=spring(13.5-k.LEFT, p["snapThickness"], k.HEIGHT-k.B,
                                  .45, False, p["barb"]/.6))


def check():
    body, stamp = k.ring(), k.disc()
    site = k.SITES[0]
    # Put the ring and disc in the first lock's coordinates.
    shift = V(-k.RAD, 0, 0)
    body, stamp = body.translate(shift), stamp.translate(shift)
    bore = k.pin(-k.RAD, 0, k.RAD+k.GAP, -1, 12)
    lid, squeezed = k.cover(), k.cover(squeeze=.45)
    lifted = k.cover(click=k.P["bump"]-k.G+.01)
    def parts(t):
        return dict(bolt=k.bolt(t), rocker=k.rocker(t), button=k.button(t),
                    cover=lid if t in (0, 1) else lifted)

    def overlaps(group):
        return {a+"-"+b: vol(group[a], group[b]) for a, b in itertools.combinations(group, 2)}

    start = parts(0)
    valid = {n: bool(s.isValid() and len(s.Solids()) == 1)
             for n, s in dict(ring=body, disc=stamp, flexed=lifted, squeezed=squeezed, **start).items()}
    motion = []
    for i in range(9):
        group = parts(i/8)
        motion.append(dict(step=i, nose_x_mm=group["bolt"].BoundingBox().xmin,
                           button_x_mm=group["button"].BoundingBox().xmin,
                           overlap_mm3=overlaps(dict(ring=body, disc=stamp, **group))))
    travel = motion[0]["nose_x_mm"]-motion[-1]["nose_x_mm"]
    # Sites are identical by 120-degree rotation. Also check adjacent sets.
    adjacent = {}
    for t in (0, 1):
        group = parts(t)
        adjacent[str(t)] = max(vol(a.translate(V(*site["p"], 0)), put(b, k.SITES[1]))
                               for a in group.values() for b in group.values())
    clear = {n: vol(s, bore) for n, s in start.items()}
    bolt, bar, key = (start[n] for n in ("bolt", "rocker", "button"))

    def path(moving, fixed, axis, length, count):
        return [max(vol(s.translate(V(*(v*length*i/count for v in axis))), other)
                    for s in moving for other in fixed) for i in range(count, -1, -1)]

    up = (0, 0, 1)
    assembly = dict(
        bolt_from_bore=path([bolt], [body], (-1, 0, 0), 14, 28),
        rocker_down=path([bar], [body, bolt], up, 6, 12),
        button_up_into_cover=path([key], [lid], (0, 0, -1), 6, 12),
        lower_with_hooks_squeezed=path([key, squeezed], [body, bolt, bar], up, 7, 28),
        release_hooks=[vol(k.cover(squeeze=d), body) for d in (.45, .3, .15, 0)])
    retention = dict(hooks_lifted=vol(lid.translate(V(0, 0, .5)), body),
                     button_lifted=vol(key.translate(V(0, 0, .6)), lid),
                     stamp_raised=vol(k.bolt(1), stamp.translate(V(0, 0, .8))),
                     stamp_lowered=vol(k.bolt(1), stamp.translate(V(0, 0, -.8))))
    forces = estimates()
    worst = max(*clear.values(), *adjacent.values(), *(max(a) for a in assembly.values()),
                *(max(row["overlap_mm3"].values()) for row in motion))
    ok = (all(valid.values()) and worst < 1e-6 and min(retention.values()) > 1e-6
          and travel >= 3 and max(forces[n]["strain_pct"] for n in ("click", "both_hooks")) < 3)
    result = dict(note="CAD only. Nominal centred pins. Sampled assembly, hooks pre-flexed. "
                       "Click held clear between stops. No print or slice.", passed=ok,
                  one_valid_solid=valid, motion=motion, nominal_travel_mm=travel,
                  nominal_bite_mm=-motion[-1]["nose_x_mm"], open_in_bore_mm3=clear,
                  adjacent_mm3=adjacent, assembly_max_pair_mm3=assembly,
                  intended_stop_interference_mm3=retention, estimated=forces)
    (HERE/"data/reverse.json").write_text(json.dumps(result, indent=2)+"\n", newline="\n")
    print("Passed:", ok, "largest unwanted overlap mm3:", worst, "travel mm:", travel)
    if not ok:
        raise SystemExit("Review data/reverse.json before export")


if __name__ == "__main__":
    check()


"""Hand calculations for the lock study. Everything here is calculated from CAD numbers and published or assumed inputs; nothing is measured.

    <python with numpy> docs/research/universal-locking-mechanism/scripts/estimate.py     writes data/estimates.json
"""
import json
import math
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parents[1]
P = json.loads((HERE/"data/params.json").read_text())
D = json.loads((HERE.parents[2]/"packages/defaults/research/duolock.json").read_text())
C, N = P["click"], P["notch"]
GAP = P["cutter"]["clearance"]
# Bambu Lab, PLA Tough+ technical data sheet V3.0 (published, printed specimens)
E_XY, STRENGTH, BREAK, RHO = 2000.0, 34.9, 9.4, 1.21
# No yield strain is published. Strength / modulus is a cautious stand-in; the Bayer guide allows 70 % of yield strain once and 60 % of that for frequent use.
YIELD = 100*STRENGTH/1860
ONCE, OFTEN = 0.7*YIELD, 0.7*0.6*YIELD
rng = np.random.default_rng(7)


def arm(defl, L=C["armLength"], t=C["arm"], b=C["armHeight"], E=E_XY):
    """Cantilever with a load at its end: force (N) and root strain (%)."""
    return 3*E*b*t**3/12*defl/L**3, 150*t*defl/L**2


def axial(p, mu, ramp=45.0):
    """Push or pull along the cutter that drives one nub up its ramp."""
    m = math.tan(math.radians(ramp))
    return p*(m + mu)/(1 - mu*m)


def r(x, n=2):
    return round(float(x), n)


engage = C["reach"] - GAP
click = {"engagement_mm": r(engage)}
for name, d in {"nominal": engage, "loose_print": engage - 0.2, "tight_print": engage + 0.2, "worst_one_side": engage + 0.35}.items():
    f, s = arm(d)
    click[name] = dict(deflection_mm=r(d), radial_N=r(f), root_strain_pct=r(s), axial_N_per_nub={f"mu_{m}": r(axial(f, m)) for m in (0.2, 0.35, 0.5)})
click["strain_limits_pct_estimate"] = dict(stand_in_yield=r(YIELD), once=r(ONCE), frequent=r(OFTEN), published_break=BREAK)
# Print variation: each of the three surfaces (stamp edge, bore, nub) off by up to 0.10 mm, uniform, and the stamp pushed anywhere in its gap.
n, cases = 200_000, {}
for k, angles in {"two_opposite": (0, 180), "three_at_120": (0, 120, 240), "three_on_a_square": (0, 90, 180)}.items():
    a = np.radians(angles)
    stamp, bore = rng.uniform(-.1, .1, (2, n, 1))
    nub = rng.uniform(-.1, .1, (n, len(a)))
    gap = np.maximum(GAP + bore - stamp, 0.02)
    th, q = rng.uniform(0, 2*np.pi, (n, 1)), np.sqrt(rng.uniform(0, 1, (n, 1)))*gap
    e = C["reach"] + nub - gap + q*np.cos(th - a)
    f = axial(arm(np.clip(e, 0, None))[0], 0.35).sum(1)
    cases[k] = dict(least_engagement_p1_mm=r(np.percentile(e.min(1), 1)), nubs_engaged_under_0p1_mm_pct=r(100*(e.min(1) < .1).mean()), release_N_p1_p50_p99=[r(v, 1) for v in np.percentile(f, [1, 50, 99])],
                    strain_pct_p99=r(np.percentile(arm(e.max(1))[1], 99)))
click["monte_carlo_pm0p10_mm_per_surface"] = cases
area = math.pi*35**2
mass = dict(stamp_70mm_g=r((area*4 + area*0.25*3)*RHO/1000, 1), handle_g=2.0)
weight = (mass["stamp_70mm_g"] + mass["handle_g"])*9.81/1000
click["stamp_and_handle_weight_N"] = r(weight)
click["hold_over_weight"] = {k: r(v["release_N_p1_p50_p99"][1]/weight, 1) for k, v in cases.items()}

# The present lock
fits = {"rail in groove, each side": .05, "rail to groove floor": .075, "lever under receiver roof": .13, "lever over lower jaw": .10, "lever boss to pressing face": .12,
        "pin head to lever": .10, "clip to ear": .05, "clip to pin shoulder": .05}
two = {k: rng.uniform(-.1, .1, (n, 2)).sum(1) + v for k, v in fits.items()}
free = np.logical_and.reduce([v > 0 for v in two.values()])
clip, pin = D["clip"], D["pin"]
t, rm = (clip["outside"] - clip["inside"])/2, (clip["outside"] + clip["inside"])/4
over = (pin["shoulder"] - clip["inside"])/2
side = pin["groove"] - clip["inside"]*math.sin(math.radians((360 - clip["wrapDeg"])/2))
duolock = dict(
    fits_mm=fits, fits_smaller_than_print_variation=sum(v < .2 for v in fits.values()), of=len(fits),
    chance_each_stays_free_pct={k: r(100*(v > 0).mean(), 0) for k, v in two.items()}, chance_all_stay_free_pct=r(100*free.mean(), 1),
    clip_strain_over_shoulder_pct=r(100*(t/2)*(1/rm - 1/(rm + over)), 1), clip_strain_pushed_on_sideways_pct=r(100*side*t/(3*math.pi*rm**2), 1),
    lever_strain_riding_the_lip_pct=r(arm(.35, D["dimpleRadius"], D["lever"]["thickness"])[1]),
    backing_bending_stiffness_left_at_groove_pct=r(100*((4 - D["groove"]["depth"])/4)**3, 0), notch_bridge_mm=D["groove"]["head"], loose_parts=10)
slide = P["slide"]
sl = dict(detent_strain_pct=r(arm(slide["bump"], slide["armLength"], slide["arm"], slide["height"])[1]), detent_radial_N=r(arm(slide["bump"], slide["armLength"], slide["arm"], slide["height"])[0]),
          push_N=r(2*axial(arm(slide["bump"], slide["armLength"], slide["arm"], slide["height"])[0], .35), 1), bearing_shear_N=r(slide["noseWidth"]*2*.7*STRENGTH*.5, 0))
# The nose has 45 degree flanks: pushed hard enough, the stamp wedges a shut bolt open again. Detent 0.2 mm looser or tighter for print error.
for n_, d_ in {"loose": -.2, "nominal": 0, "tight": .2}.items():
    f_, s_ = arm(slide["bump"] + d_, slide["armLength"], slide["arm"], slide["height"])
    sl["detent_" + n_] = dict(strain_pct=r(s_), push_bolt_N=r(2*axial(f_, .35), 1), stamp_wedges_one_bolt_open_N=r(axial(2*axial(f_, .35), .35), 1))
out = dict(note="Calculated or assumed. Nothing is measured. Print variation of up to 0.10 mm on each surface is an assumption.",
           inputs=dict(E_MPa=E_XY, strength_MPa=STRENGTH, density=RHO, source="Bambu Lab PLA Tough+ technical data sheet V3.0", friction="0.2 to 0.5, assumed"), click=click, masses=mass, duolock=duolock, slide=sl)
(HERE/"data/estimates.json").write_text(json.dumps(out, indent=2) + "\n", newline="\n")
print(json.dumps(out, indent=1))

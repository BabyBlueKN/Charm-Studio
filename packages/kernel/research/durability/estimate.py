"""Hand estimates behind docs/research/v7/DURABILITY.md, plus the CAD check of the click parts. Not measurements.
Writes docs/research/v7/durability/estimates.json."""
import json, math

import numpy as np

from click import C, HERE, P, click_handle, deg, disc, mid, run, spin

M = C.material
MU = M.friction


def v7_stiffness():
    """How far the locked V7 parts spring at all: lugs and tabs as short cantilevers (bending and shear), in series."""
    def ledge(e, width, thick, reach):
        bend = e*width*thick**3/(4*reach**3)
        shear = e/2.7*width*thick*5/6/reach
        return 1/(1/bend + 1/shear)
    width = math.radians(2*P.lugHalfDeg)*7.0
    lug = ledge(M.petgYoungMPa, width, P.lugTop - P.lugBottom, 7.0 - P.stub)
    tab = ledge(2680, width, 1.2, P.radius - 7.0)            # PLA Basic, X-Y modulus from Bambu Lab's data sheet
    return 2/(1/lug + 1/tab)


def friction_torque(clamp):
    """Lug faces at r 7.0 plus the 45 degree seat at about r 7.1."""
    return MU*clamp*(7.0 + 7.1/math.cos(math.radians(45)))


def top(r, th):
    """Height of the handle's upper face beside the grip: the base cone or the grip's shoulder, whichever is higher."""
    g, (c, d) = P.grip, P.grip.controls
    t = np.linspace(0, 1, 400)
    y = (1 - t)**3*g.hub + 3*t*(1 - t)**2*c[0] + 3*t*t*(1 - t)*d[0] + t**3*g.neck
    z = 3*t*(1 - t)**2*c[1] + 3*t*t*(1 - t)*d[1] + t**3*g.shoulder
    return np.maximum(P.edge + (P.radius - r)*P.topSlope, P.edge + np.interp(abs(r*math.sin(th)), y[::-1], z[::-1], left=g.shoulder, right=0))


def arm(push):
    """Curved cantilever from the slit's end to the nub's holding corner, pushed inward by `push`: force (N), root strain (%)."""
    m = mid("normal")
    load = math.radians(C.ridge.holdDeg + deg(C.lockOverlapMm, m) - deg(run(C.nub.radius - m, C.nub.holdFlankDeg), m))
    th = np.linspace(math.radians(C.slit.rootDeg), load, 200)
    rim, give, strain = P.radius - C.seatRelief, 0.0, 0.0
    for k, a in enumerate(th):
        r = np.linspace(C.slit.outer, rim, 300); dr = r[1] - r[0]
        b = np.clip(top(r, a) - np.where(r < C.stub, P.lugBottom, np.maximum(P.lugBottom, r - rim)), 0, None)
        c = (r*b).sum()/b.sum()
        i = ((r - c)**2*b).sum()*dr
        moment = c*math.sin(load - a)
        give += moment**2/(M.petgBendingMPa*i)*c*(th[1] - th[0])*(0.5 if k in (0, len(th) - 1) else 1)
        strain = max(strain, moment*max(c - C.slit.outer, rim - c)/(M.petgBendingMPa*i))
    force = push/give
    return force, 100*strain*force


def click(size):
    push = C.nub.radius - getattr(C.ridgeRadius, size)
    force, strain = arm(push)
    lean = math.atan(MU)
    out = lambda flank: 2*force*math.tan(math.radians(flank) + lean)*mid(size)
    height = -P.lugBottom - 0.95                              # nub and ridge face each other over this height
    side = force/math.cos(math.radians(C.nub.holdFlankDeg) + lean)*math.cos(lean)
    return dict(overlap_mm=round(push, 2), arm_force_N=round(force, 1), arm_strain_pct=round(strain, 2),
                extra_torque_to_lock_Nmm=round(out(C.nub.leadFlankDeg)), extra_torque_to_release_Nmm=round(out(C.nub.holdFlankDeg)),
                flank_pressure_MPa=round(side/(height*push/math.sin(math.radians(C.nub.holdFlankDeg)))))


def cad():
    h, rows = click_handle(), {}
    for size in ("normal", "firm"):
        s, by = disc(size), {}
        for a in (45, 35, 20, 12, 8, 4, 2, 0, 90):
            parts = spin(h, a).intersect(s).Solids()
            rad = lambda q: math.hypot(q.Center().x, q.Center().y)
            by[str(a)] = dict(ribs_mm3=round(sum(q.Volume() for q in parts if rad(q) > 6.7), 4), nubs_mm3=round(sum(q.Volume() for q in parts if rad(q) <= 6.7), 4))
        rows[size] = by
    return rows


if __name__ == "__main__":
    k = v7_stiffness()
    report = dict(
        note="Hand estimates and CAD overlaps. Not measured.",
        v7=dict(stiffness_N_per_mm=round(k), spring_travel_mm_at_58N=round(58/k, 3),
                untwist_torque_Nmm={f"clamp_{c}N": round(friction_torque(c)) for c in (58, 31, 8, 4)}),
        click={s: click(s) for s in ("normal", "firm")},
        overlap_by_handle_angle_0_is_locked_45_is_entry=cad())
    for s in ("normal", "firm"):
        o = report["overlap_by_handle_angle_0_is_locked_45_is_entry"][s]
        assert o["45"] == dict(ribs_mm3=0, nubs_mm3=0) and o["8"]["nubs_mm3"] > 0.1 and o["90"]["nubs_mm3"] == 0 and o["0"]["nubs_mm3"] < 0.01
    (HERE.parents[3]/"docs/research/v7/durability/estimates.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=1))

"""Measure the joint as the slicer really lays it down, for the V7 fit test and the click test pieces.

  <python with shapely> packages/kernel/research/durability/check_print.py <folder of tools/bambu/durability-test-a1.ts> [<V7 discs.gcode>]

Writes docs/research/v7/durability/printed-audit.json. Line positions and widths only: no sag, shrinkage or ooze."""
import json, sys
from pathlib import Path

from contact import *
from printed import layers

out = Path(sys.argv[1])
ROOT = Path(__file__).resolve().parents[4]
one = lambda name: layers(next((out/"sliced"/name).glob("*.gcode")))
discs, handles = one("1 Discs - A1 - PLA"), one("2 Handles - A1 - PETG")
A1 = 128
plain, click, click5 = (slices(handles, (A1 + dx, A1), False) for dx in (-34, 0, 34))
CONTROL, NORMAL, FIRM = (slices(discs, (A1 + dx, A1), True) for dx in (-34, 0, 34))
r2 = lambda v, n=3: round(float(v), n)


def wedge_row(disc, handle, locked):
    """Squeeze by angle still to turn; locked = handle angle at the stop, turning clockwise onto it."""
    t, h, rows = tab_depth(disc), lug_top(handle), {}
    for left in (45, 30, 20, 15, 10, 5, 0):
        q = squeeze(t, h, locked + left)
        on = np.nan_to_num(q) > 1e-3
        rows[str(45 - left)] = dict(touching_mm2=r2(on.sum()*STEP**2), deepest_mm=r2(np.where(on, q, 0).max(), 2), squeezed_mm3=r2(np.where(on, q, 0).sum()*STEP**2))
    facing = r2((~np.isnan(squeeze(t, h, locked))).sum()*STEP**2, 2)
    return dict(lug_area_under_tabs_mm2=facing, by_turn_deg=rows)


def at(stack, z):
    return next(m for z0, z1, m in stack if z0 <= z < z1)


def near(deg, half):
    return abs((TH - deg + 180) % 360 - 180) < half


def click_row(disc, handle):
    """Nub against ridge, layer by layer over the height both have."""
    rows = []
    for k in range(6):
        d = 1.24 + 0.16*k                         # depth below the rear face
        s, h = at(disc, d), at(handle, LUG_BOTTOM - d)
        ridge = min(R[s & near(a, 3) & (R > 5.9)].min() for a in (135, 315))
        nub = max(R[h & near(a, 3) & (R < 7)].max() for a in (126.5, 306.5))
        bore = R[s & near(90, 10) & (R > 5.9)].min()
        slit = R[h & near(80, 1) & (R > 5.06 - 0.1) & (R < 6.3)].min() - R[h & near(80, 1) & (R < 4.5)].max()
        rows.append(dict(depth_mm=r2(d, 2), ridge_radius=r2(ridge, 2), nub_radius=r2(nub, 2), overlap_mm=r2(nub - ridge, 2), slit_mm=r2(slit, 2)))
    # the open slit must stay one gap from the arm root to the free end
    free = [bool(((near(a, 0.5) & (R > 4.3) & (R < 5.1) & ~at(handle, 1.0)).sum()) > 0) for a in range(42, 130, 4)]
    return dict(layers=rows, mean_overlap_mm=r2(np.mean([q["overlap_mm"] for q in rows]), 2), slit_open_all_along=all(free))


report = dict(
    note="From Bambu Studio G-code. Line positions and widths only: no sag, shrinkage or ooze. Not a physical measurement.",
    control_tight=wedge_row(CONTROL, plain, 0),
    click_normal=dict(wedge=wedge_row(NORMAL, click, 0), click=click_row(NORMAL, click)),
    click_firm=dict(wedge=wedge_row(FIRM, click5, 0), click=click_row(FIRM, click5)),
)
if len(sys.argv) > 2:                             # the three receivers the owner printed
    old = layers(sys.argv[2])
    report["owner_fit_test"] = {n: wedge_row(slices(old, (A1 + dx, A1), True), plain, 0) for n, dx in (("loose_1", -34), ("normal_2", 0), ("tight_3", 34))}
    h = lug_top(plain)
    report["rib_tops_mm2"] = {f"{z:.2f}": r2(np.isclose(h, z).sum()*STEP**2) for z in (0.84, 1.00)}
path = ROOT/"docs/research/v7/durability/printed-audit.json"
path.write_text(json.dumps(report, indent=2) + "\n")
for k, v in report.items(): print(k, json.dumps(v))

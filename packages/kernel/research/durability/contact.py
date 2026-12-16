"""Contact between a printed V7 disc and a printed handle at any twist angle, from sliced G-code.

Use frame of wedge.py: z = 0 is the stamp's rear face. The disc prints mouth down, so its printed height is
the depth below the rear face and print y is mirrored; the handle prints on its lugs at use z = -2.12.
At one point of the lug ring: squeeze = tab depth + handle top height - 2.12 (positive: the parts overlap)."""
import math

import numpy as np
import shapely

STEP = 0.02                    # grid, mm
LUG_BOTTOM = 2.12
N = int(7.6/STEP)
GRID = np.arange(-N, N + 1)*STEP
X, Y = np.meshgrid(GRID, GRID)
R, TH = np.hypot(X, Y), np.degrees(np.arctan2(Y, X)) % 360


def slices(layers, centre, mirror):
    """Filled mask of each layer on the use-frame grid."""
    out = []
    for z0, z1, poly in layers:
        part = poly.intersection(shapely.box(centre[0] - 8, centre[1] - 8, centre[0] + 8, centre[1] + 8))
        out.append((z0, z1, shapely.contains_xy(part, centre[0] + X, centre[1] + (-Y if mirror else Y))))
    return out


def tab_depth(disc):
    """Depth of the tab's bearing face: top of the solid that starts in the first millimetre below the mouth."""
    depth, alive = np.zeros_like(X), np.ones_like(X, bool)
    for z0, z1, m in disc:
        if z1 > 2.3: break
        if z0 < 0.7: depth[m] = z1; continue           # the 45 degree mouth opens in these layers
        alive &= m & (depth >= z0 - 1e-6) & (depth > 0.6)
        depth[alive] = z1
    return np.where(depth > 0.9, depth, np.nan)


def lug_top(handle, top=1.05):
    """Height of the lug and rib tops outside the stub."""
    h = np.zeros_like(X)
    for _, z1, m in handle:
        if z1 <= top: h[m] = z1
    return np.where((h > 0) & (R > 6.72), h, np.nan)


def turn(field, deg):
    """The handle's field after turning it by deg (counter-clockwise from behind), nearest grid point."""
    a = math.radians(deg)
    x, y = X*math.cos(a) + Y*math.sin(a), -X*math.sin(a) + Y*math.cos(a)
    i, j = np.rint(y/STEP).astype(int) + N, np.rint(x/STEP).astype(int) + N
    ok = (abs(i - N) <= N) & (abs(j - N) <= N)
    return np.where(ok, field[np.clip(i, 0, 2*N), np.clip(j, 0, 2*N)], np.nan)


def squeeze(depth, height, deg):
    return depth + turn(height, deg) - LUG_BOTTOM

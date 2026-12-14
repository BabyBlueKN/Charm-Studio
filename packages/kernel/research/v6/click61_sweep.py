"""Pad deflection against rotation from exact CAD interference (bisection), compared with click61_model."""
import json

import numpy as np

from click61_fit import P, boss, spring
from click61_model import base_params, u_curve

TH = [0, -1, -2, -3, -4, -5, -6, -7, -8, -9, -10, -11, -12, -13, -14, -16, -18, 4, 8, 20, 45]


def cad_u(post, th, hi=0.8, steps=9):
    b = post.rotate((0, 0, 0), (0, 0, 1), th)
    if b.intersect(spring(P, 0.)).Volume() < 1e-6:
        return 0.
    lo = 0.
    for _ in range(steps):
        m = (lo+hi)/2
        if b.intersect(spring(P, m)).Volume() < 1e-6:
            hi = m
        else:
            lo = m
    return hi


if __name__ == "__main__":
    post = boss(P)
    model = u_curve(np.array(TH, float), base_params(), 0.)
    rows = [dict(theta=t, cad=round(cad_u(post, t), 4), model=round(float(m), 4)) for t, m in zip(TH, model)]
    print(json.dumps(rows, indent=1))

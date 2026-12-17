"""Does the bolt of a sideways slide bind? Flat statics: the drive presses on the bolt's slanted slot or groove and rubs along it, the bolt leans on the walls of
its channel and rubs there, and something holds the nose back with 1 N. All parts stiff, with a little room. Calculated; friction is assumed.

Where the bolt touches depends on how the parts lie, so all ways are tried. Where none is left, no push however hard moves the bolt: it binds.
"""
import itertools
import math

import numpy as np


def push(slope, low, high, at, mu, way=1, nose=0.0, tip=0.0):
    """Push on the button per newton at the nose: (the least, the most) over all ways to touch, or None if it binds. `slope`: bolt travel per button travel.
    `low`, `high`: the bolt's two straight sides in the channel, as (y, x from, x to). `at`: where the drive presses, (x, y): one point for a pin; for a rib the
    ends of both its sides in the groove, as (x, y, 1 for the side to the stamp or -1). `way`: 1 the bolt goes out to the stamp (-x, button +y), -1 back. `nose`, `tip`: y and x where the nose is held back."""
    n, t = np.array([-1, slope])/math.hypot(1, slope), np.array([slope, 1])/math.hypot(1, slope)          # square to the slot, and along it
    move = np.array([-way, 0])
    touch = [(True, way*(side*n + mu*t), p) for p in at for side in (p[2:] or (1,))]
    touch += [(False, np.array([0, s]) - mu*move, (x, y)) for (y, *xs), s in ((low, 1), (high, -1)) for x in xs]
    found = []
    for trio in itertools.combinations(touch, 3):
        m = np.array([[c[0] for _, c, _ in trio], [c[1] for _, c, _ in trio], [p[0]*c[1] - p[1]*c[0] for _, c, p in trio]])
        if abs(np.linalg.det(m)) < 1e-9:
            continue
        f = np.linalg.solve(m, [move[0], move[1], tip*move[1] - nose*move[0]])
        if (f >= -1e-9).all():
            d = sum(q*c for q, (drive, c, _) in zip(f, trio) if drive)
            found.append(float(abs(d[1]) + mu*abs(d[0])))
    return (round(min(found), 1), round(max(found), 1)) if found else None


def plate13(mu):
    """The sideways slide that was printed on plate 13 and bound: going out, and coming back."""
    import sideslide as o

    n, res = o.K["nose"]/2, []
    for way in (1, -1):
        r = []
        for t in np.linspace(0, 1, 7):
            d = o.K["travel"]*(1 - t)          # the bolt is drawn back by this
            pin, front = (o.K["pinAt"] - d, o.Y1 + (o.Y2 - o.Y1)*t), o.GAP - d
            r += [push(o.K["slope"], (-n, max(o.TIP, front), o.TAIL), (o.YB, max(1.2, front), o.TAIL), [pin], mu, way, y, o.TIP) for y in (-n, 0, n)]
        res.append(None if None in r else [max(a for a, _ in r), max(b for _, b in r)])
    return res

"""The pieces of cutter and stamp that the finalists are built on: a straight edge, or one curve."""
import json
import math

import numpy as np

from parts import C, DEEP, GAP, HERE, K, LIP, N, NUB_Z, T0, T1, WALL, Click, box, notch_tool, slab

BACK, RELIEF = 4.0, 3.0


class Edge:
    """A piece of edge around the nub: straight (k = 0), outward curve (k > 0) or inward curve (k < 0); k is 1/radius."""

    def __init__(self, k, half=24.0):
        self.k, self.half = k, half if not k else min(half, 1.35/abs(k))

    def at(self, s, o):
        """Point at length s along the edge and o outward from it."""
        if not self.k:
            return o, s
        r = 1/self.k
        a = s*self.k
        return -r + (r + o)*math.cos(a), (r + o)*math.sin(a)

    def band(self, o0, o1, z0, z1):
        n = 72
        ss = np.linspace(-self.half, self.half, n + 1)
        return slab([self.at(s, o0) for s in ss] + [self.at(s, o1) for s in ss[::-1]], z0, z1)

    def wall_pts(self, t0, t1):
        return [p for p in (self.at(s, WALL - 0.8) for s in np.linspace(-self.half, self.half, 97)) if t0 <= p[1] <= t1]

    def dist(self, x, y):
        return x if not self.k else (math.hypot(x + 1/self.k, y) - abs(1/self.k))*(1 if self.k > 0 else -1)

    def suit(self, cls):
        """Least standoff and best lean for the module here, as the placement search does it."""
        best = None
        for tilt in P_TILTS:
            for stand in np.arange(WALL, 6.01, 0.1):
                m = cls(stand, tilt)
                a, b = (-C["nubWidth"]/2 - C["endGap"], C["armLength"] + .6) if cls is Click else (m.span[0] - .8, m.span[1] + .8)
                if all(self.dist(*m.at(t, o)) >= WALL - .02 for t in np.linspace(a, b, 17) for o in (0, DEEP/2)):
                    beyond = max(self.dist(*m.at(t, DEEP)) for t in (T0, T1)) - LIP
                    if best is None or beyond < best[0] - .05:
                        best = (beyond, round(float(stand), 2), tilt)
                    break
        return best


P_TILTS = json.loads((HERE/"data/params.json").read_text())["placement"]["tiltsDeg"]


def cutter(edge):
    """Wall, taper and lip. The sloped lip is drawn in 0.25 mm steps, always under the true slope."""
    w = edge.band(GAP, WALL, 0, 4)
    for z in np.arange(4, 17, 1.0):
        w = w.fuse(edge.band(GAP, GAP + 2 - 1.5*(z + 1 - 4)/13, z, z + 1))
    w = w.fuse(edge.band(WALL - .5, LIP, 0, 2.5))
    for z in np.arange(2.5, 4, .25):
        w = w.fuse(edge.band(WALL - .5, LIP - 4*(z + .25 - 2.5)/1.5 + 1e-4, z, z + .25) if z < 3.7 else edge.band(WALL - .5, WALL + .02, z, 4))
    return w.clean()


def stamp(edge, notched=True):
    s = edge.band(-14, 0, 0, BACK).fuse(edge.band(-12, -1.5, BACK, BACK + RELIEF))
    return s.cut(notch_tool()).clean() if notched else s.clean()


def needed(h, reach, centre=NUB_Z):
    """How far the nub must move out for the stamp to pass with its rear face at height h: exact for these straight flanks."""
    zs = np.linspace(centre - 1.2, centre + 1.2, 481)
    half = C["tipHalf"]
    tip = np.where(abs(zs - centre) <= half, GAP - reach, GAP - reach + (abs(zs - centre) - half))
    z = zs - h
    cut = N["rootHalf"]
    edge = np.where((z < 0) | (z > BACK + RELIEF), -99., np.where(z > BACK, -1.5, 0.))
    n = abs(z - N["centreFromRear"])
    edge = np.where((z >= 0) & (z <= BACK) & (n < cut + N["depth"]), -N["depth"] + np.clip(n - cut, 0, None), edge)
    return max(0., float((edge - tip)[tip < GAP].max()))

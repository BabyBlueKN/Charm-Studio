"""The flat bolt: a thin bar that lies along the rim, inside the lip. Its two wings are the spring, so nothing long points outward.

Frame as in parts.py. The ear is solid up to `ride`; only the bolt's middle block runs in a groove below that. A finger that squeezes
the rim meets the ear, not the bolt. Under the block a ridge clicks into one of two grooves in the floor: shut and open.
The wings' ends lean 45 degrees and are held under the ear's leaning sides. The bolt goes in from outside.
Print: ear with the cutter; bolt standing on its outer face, so every outline here is drawn by the nozzle and not by layers,
and the wings bend along the layers, not across them.

With the word `solid` behind any command: the version without a gap under the fingertip grip (`barSolid` in data/params.json).
"""
import sys

import cadquery as cq
import numpy as np
from scipy.spatial import ConvexHull

from parts import C, GAP, K, P, S, V, box, g_z, slab

SOLID = "solid" in sys.argv[1:]
TAG = "-solid" if SOLID else ""
B = {**P["bar"], **(P["barSolid"] if SOLID else {})}
TRAVEL = B["travel"]


class Bar:
    def __init__(self, stand=B["stands"][0], gap=0.0):
        """`gap`: extra room everywhere, for the test plate."""
        self.X0, self.gap = stand, gap
        self.x0, self.x1 = stand + .2, stand + .2 + B["depth"]
        self.X1 = self.x1 + TRAVEL + B["recess"]

    def body(self, wall_pts):
        e, c = B["earWidth"]/2, B["corner"]
        pts = np.array([(self.X0, -e), (self.X1 - c, -e), (self.X1, -e + c), (self.X1, e - c), (self.X1 - c, e), (self.X0, e), *wall_pts])
        return slab(pts[ConvexHull(pts).vertices], 0, B["earThickness"])

    def _wing(self, x0, x1, g, z0, z1, blunt=0.0):
        """(y, z) outline with both ends leaning 45 degrees, wide side down. `blunt` takes off the sharp tip, which a nozzle cannot draw."""
        h = B["half"] + g*2**.5 - (z0 - B["ride"] - B["under"])
        return cq.Workplane("YZ", origin=(x0, 0, 0)).polyline([(blunt - h, z0), (h - blunt, z0), *([(h - blunt, z0 + blunt)] if blunt else []), (h - (z1 - z0), z1), (-h + z1 - z0, z1), *([(blunt - h, z0 + blunt)] if blunt else [])]).close().extrude(x1 - x0).val()

    def _ridge(self, x, z, r, grow):
        """Ridge along Y with 45 degree sides, `r` high from z downward."""
        w = B["block"]/2 + (self.gap + B["blockGap"] if grow else -.2)
        f = .15 + (.08 if grow else 0)
        return cq.Workplane("XZ", origin=(0, w, 0)).polyline([(x - f - r, z), (x - f, z - r), (x + f, z - r), (x + f + r, z)]).close().extrude(2*w).val()

    def cuts(self):
        f, t, g = B["floor"], B["earThickness"], self.gap
        w = B["block"]/2 + B["blockGap"] + g
        far = self.X1 + 2
        out = [box(self.X0, far, -B["earWidth"]/2, B["earWidth"]/2, t, K["lipHeight"] + 1),
               self._wing(self.X0, far, B["endGap"] + g, B["ride"], t + .01),
               box(self.X0, far, -w, w, f, B["ride"] + .1),
               box(-.2, self.X0 + .2, -w, w, f, B["top"] + .4)]
        x = self.x0 + B["depth"]/2
        return out + [self._ridge(q, f + .02, B["groove"], True) for q in (x, x + TRAVEL)]

    def bolt(self, pull=0.0, ridge=True):
        x0, x1, w, zc = self.x0, self.x1, B["block"]/2, S["floor"] + g_z()
        f, r, q = B["floor"] + .1, S["noseReach"], C["tipHalf"]
        under = B["ride"] + B["under"] + B["thick"]          # blade side of the wings
        s = self._wing(x0, x1, 0, B["ride"] + B["under"], under, B["tipBlunt"])
        s = s.fuse(box(x0, x1, -w, w, f, B["top"]), box(GAP, x0 + .1, -w, w, f, B["top"]))
        pts = [(GAP + .1, zc - q - r), (GAP, zc - q - r), (GAP - r, zc - q), (GAP - r, zc + q), (GAP, zc + q + r), (GAP + .1, zc + q + r)]
        tip = cq.Workplane("XZ", origin=(0, w, 0)).polyline(pts).close().extrude(2*w).val().intersect(box(-3, 3, -5, 5, f, B["top"]))
        click = self._ridge(x0 + B["depth"]/2, f + .01, B["bump"], False)
        # the fingertip tab stands on the block only: joined to the wings it stiffens them, so the solid version has longer wings
        top = under + B["ribGap"] + B["rib"]
        rib = box(x0, x1, -w, w, B["top"] - .1, top).fuse(box(x0, x1, -B["ribWidth"]/2, B["ribWidth"]/2, top - B["rib"] - (0 if B["ribGap"] else .1), top))
        # the outer face is the first layer: a squashed edge there may not rub on the floor
        c = B["footRelief"]
        foot = cq.Workplane("XZ", origin=(0, w + 1, 0)).polyline([(x1 - c, f), (x1 + 1, f + c + 1), (x1 + 1, f - 1), (x1 - c, f - 1)]).close().extrude(2*w + 2).val()
        return s.fuse(tip, rib, *([click] if ridge else [])).cut(foot).clean().translate(V(pull, 0, 0))


def spring(slack=B["endGap"]*2**.5, extra=0.0):
    """Two wings as cantilevers from the block, free up to their held ends. Force in N, strain in percent. Friction 0.35, 45 degree ridge."""
    root = (B["block"] if B["ribGap"] else B["ribWidth"])/2
    t, ln = B["thick"], B["half"] - .4 - root
    d = max(0., B["bump"] - .1 - slack + extra)
    f = 2*3*2000*(B["depth"]*t**3/12)*d/ln**3
    return dict(bend_mm=round(d, 2), strain_pct=round(150*t*d/ln**2, 2), push_N=round(f*(1 + .35)/(1 - .35), 1))

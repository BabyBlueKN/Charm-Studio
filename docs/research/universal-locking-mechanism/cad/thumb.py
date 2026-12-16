"""The thumb bolt: a bolt with a slider on the hand's side of the rim, away from the blade, and a nose that reaches 3 mm into the opening.

Frame as in parts.py: z = 0 is the pressing face, the hand is at z < 0, the blade at +z.
The bolt is one piece shaped like an H lying down: button (hand's side), neck through a slot in the rim, and on the blade side a block with
two wings. The rim between button and wings holds it, so no roof or leaning side is needed. The wings are the spring: a ridge under each tip
clicks into one of two grooves, shut and open. The open groove has a steeper outer side, so that opening does not pull the bolt out.
The nose runs through a window in the cutter's wall, and the window carries the load.
Print: cutter as always; bolt standing on its outer face, nose up, so that every outline of the H is drawn by the nozzle.
"""
import math

import cadquery as cq
import numpy as np
from scipy.spatial import ConvexHull

from parts import GAP, HOME, P, V, box, slab

B, TAG = P["thumb"], "-thumb"
TRAVEL, REST, F = B["travel"], HOME, B["floor"]
LOW = F + B["play"]/2                     # underside of block and wings; the button lies as far from the pressing face


def prism(plane, pts, a, b):
    """`pts` (y, z) from x = a to b for "YZ"; (x, z) from y = a to b for "XZ"."""
    o, s = ((a, 0, 0), b - a) if plane == "YZ" else ((0, a, 0), a - b)
    return cq.Workplane(plane, origin=o).polyline(pts).close().extrude(s).val()


def notch():
    """Square pocket in the stamp's edge, in print position (rear face z = 0). Its roof is a short bridge."""
    w = B["notchWidth"]/2
    return box(-B["notchDepth"], 1, -w, w, B["notchFrom"], B["notchTo"])


class Thumb:
    def __init__(self, stand=B["stands"][0], gap=0.0):
        self.X0 = stand
        self.x0, self.x1 = stand + .2, stand + .2 + B["depth"]
        self.X1 = self.x1 + TRAVEL + B["recess"]
        self.mid = self.x0 + B["depth"]/2

    def body(self, wall_pts):
        e, c = B["earWidth"]/2, B["corner"]
        pts = np.array([(self.X0, -e), (self.X1 - c, -e), (self.X1, -e + c), (self.X1, e - c), (self.X1 - c, e), (self.X0, e), *wall_pts])
        return slab(pts[ConvexHull(pts).vertices], 0, B["earThickness"])

    def _ridge(self, x, top, bottom, grow, stop, y0, y1):
        """Ridge along Y under the wings: 45 degrees on the inner side, `stop` degrees on the outer side."""
        f, h = .15 + grow, top - bottom
        pts = [(x - f - h, top), (x - f, bottom), (x + f, bottom), (x + f + h/math.tan(math.radians(stop)), top)]
        return [prism("XZ", pts, *q) for q in ((y0, y1), (-y1, -y0))]

    def cuts(self):
        far, w, n, k = self.X1 + 3, B["half"] + B["sideGap"], B["neck"]/2 + B["neckGap"], B["nose"]/2 + B["windowGap"]
        y0 = B["half"] - B["ridgeLength"] - .4
        out = [box(self.X0, far, -w, w, F, 6), box(self.X0, far, -n, n, -1, F + .1), box(-.2, self.X0 + .2, -k, k, F, B["noseTop"] + B["windowGap"])]
        return out + self._ridge(self.mid, F + .001, B["grooveFloor"], .08, 45, y0, w) + self._ridge(self.mid + TRAVEL, F + .001, B["grooveFloor"], .08, B["ridgeStop"], y0, w)

    def bolt(self, pull=0.0, ridge=True, click=0.0, grooves=2, height=B["buttonHeight"]):
        """`click`: extra height of the ridges. `grooves`: how many on the button."""
        x0, x1, h, s, n = self.x0, self.x1, B["half"], B["shoulder"]/2, B["neck"]/2
        top, t, c = -B["play"]/2, LOW + B["thick"], B["tipCorner"]
        wings = slab([(x0, -h), (x1 - c, -h), (x1, -h + c), (x1, h - c), (x1 - c, h), (x0, h)], LOW, t)
        block = box(x0, x1, -s, s, LOW, B["noseTop"]).fuse(box(x0, x1, -n, n, top - .1, LOW + .1))
        # nose: bevelled tip that finds the notch
        a, k, b, z0, z1 = GAP - B["reach"], B["nose"]/2, B["noseBevel"], B["noseBottom"], B["noseTop"]
        nose = prism("XZ", [(x0 + .1, z0), (a + b, z0), (a, z0 + b), (a, z1 - b), (a + b, z1), (x0 + .1, z1)], -k, k)
        nose = nose.intersect(slab([(x0 + .1, -k), (a + b, -k), (a, -k + b), (a, k - b), (a + b, k), (x0 + .1, k)], 0, 5))
        # button
        g, r, u = B["button"]/2, B["buttonCorner"], top - height
        button = prism("YZ", [(-g, top), (-g, u + r), (-g + r, u), (g - r, u), (g, u + r), (g, top)], B["buttonInner"], x1)
        e = .5
        button = button.intersect(prism("XZ", [(B["buttonInner"], top), (B["buttonInner"], u + e), (B["buttonInner"] + e, u), (x1 - e, u), (x1, u + e), (x1, top)], -g, g))
        m = (B["buttonInner"] + x1)/2
        for i in range(grooves):
            q = m + 1.3*(i - (grooves - 1)/2)
            button = button.cut(prism("XZ", [(q - .5, u - .01), (q, u + .5), (q + .5, u - .01)], -g - 1, g + 1))
        ridges = self._ridge(self.mid, LOW + .01, LOW - B["ridge"] - click, 0, B["ridgeStop"], h - B["ridgeLength"] - .1, h - .1) if ridge else []
        return wings.fuse(block, nose, button, *ridges).clean().translate(V(pull, 0, 0))


def spring(extra=0.0):
    """Two wings as cantilevers from the block to the ridges. The rim lets the bolt drop by `play` before a wing must bend.
    Force in N, strain in percent; friction 0.35, stiffness 2000 N/mm2. `pull_out_N`: past the steep side of the open groove."""
    t, ln = B["thick"], B["half"] - .1 - B["ridgeLength"]/2 - B["shoulder"]/2
    d = max(0., B["ridge"] - B["play"] + extra)
    f = 2*3*2000*(B["depth"]*t**3/12)*d/ln**3
    k = math.tan(math.radians(B["ridgeStop"]))
    return dict(bend_mm=round(d, 2), strain_pct=round(150*t*d/ln**2, 2), push_N=round(f*1.35/.65, 1), pull_out_N=round(f*(k + .35)/(1 - .35*k), 1))


def nose_load():
    """What one shut bolt carries by its shape. Bending at the window, across the layers; data sheet 21 N/mm2 that way, half of it allowed."""
    arm = GAP + (B["reach"] - GAP)/2
    w = B["nose"]*(B["noseTop"] - B["noseBottom"])**2/6
    return dict(bite_mm=round(B["reach"] - GAP, 2), allowed_N=round(21/2*w/arm, 1), breaks_about_N=round(21*w/arm, 1))

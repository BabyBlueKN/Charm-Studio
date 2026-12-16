"""The hidden bolt: the thumb bolt's nose and stamp notch, but everything lies under the rim, on the blade side, so the hand's side stays smooth.
A fin stands on it, to pinch between thumb and finger.

Frame as in parts.py. One piece: the fin goes down to the floor of a channel in the rim and carries the nose. Two wings at its outer end are the
spring; their ends lean 45 degrees and are held under the channel's leaning sides. A ridge under the fin clicks into one of two grooves.
Near the nose two small shoulders slide under leaning sides of their own when the bolt is shut: they hold the stamp's load, not the wings.
Print: standing on the outer face, nose up.
"""
import math

import cadquery as cq
import numpy as np
from scipy.spatial import ConvexHull

from parts import GAP, P, V, box, slab
from thumb import Thumb, prism

B = {**P["thumb"], **P["under"]}
TAG, TRAVEL, F = "-under", B["travel"], B["floor"]


class Under:
    _ridge = Thumb._ridge

    def __init__(self, stand=B["stands"][0], gap=0.0):
        self.X0 = stand
        self.x0, self.x1 = stand + .2, B["outer"]
        self.w0 = self.x1 - B["depth"]                  # where the wings begin
        self.X1 = self.x1 + TRAVEL + B["recess"]
        self.mid = self.x0 + B["ridgeAt"]

    def body(self, wall_pts):
        e, c = B["earWidth"]/2, B["corner"]
        pts = np.array([(self.X0, -e), (self.X1 - c, -e), (self.X1, -e + c), (self.X1, e - c), (self.X1 - c, e), (self.X0, e), *wall_pts])
        return slab(pts[ConvexHull(pts).vertices], 0, B["earThickness"])

    @staticmethod
    def _wing(x0, x1, rise, z0, z1, blunt=0.0):
        """Both ends lean 45 degrees, wide side down. `rise`: how much higher the leaning side lies than the bolt's own."""
        h = B["half"] + rise - (z0 - F - B["under"])
        pts = [(h - blunt, z0), *([(h - blunt, z0 + blunt)] if blunt else []), (h - (z1 - z0), z1)]
        return prism("YZ", pts + [(-y, z) for y, z in reversed(pts)], x0, x1)

    def _shoulder(self, x0, x1, side, rise, low, high):
        s, n, e = B["shoulderHalf"], B["fin"]/2, B["shoulderEdge"]
        z = e + rise - side
        pts = [(s + side, low), (s + side, z), (s + side - (high - z), high)]
        return prism("YZ", pts + [(-y, q) for y, q in reversed(pts)], x0, x1)

    def cuts(self):
        far, t, e, n, k = self.X1 + 3, B["earThickness"], B["earWidth"]/2, B["fin"]/2 + B["finGap"], B["nose"]/2 + B["windowGap"]
        out = [box(self.X0, far, -e, e, t, 6), box(self.X0, far, -n, n, F, 6),
               self._wing(self.w0 - .2, far, B["endGap"]*2**.5, F, t + .01),
               self._shoulder(self.X0, self.w0, .25, B["shoulderRise"], F, t + .01),
               box(-.2, self.X0 + .2, -k, k, F, B["roof"])]
        a = B["ridgeHalf"] + .3
        for x, stop in ((self.mid, 45), (self.mid + TRAVEL, B["ridgeStop"])):
            out += self._ridge(x, F + .001, B["grooveFloor"], .08, stop, -.01, a)
        return out

    def bolt(self, pull=0.0, ridge=True, click=0.0, grooves=2):
        x0, x1, f, n, top = self.x0, self.x1, F + .1, B["fin"]/2, B["finTop"]
        s = self._wing(self.w0, x1, 0, F + B["under"], F + B["under"] + B["thick"], B["tipBlunt"])
        # fin: rounded top edges, upright grooves on both sides for the fingers, 1 to 3 grooves on top as a mark
        e, u = .6, B["earThickness"] + .3
        fin = prism("YZ", [(-n, f), (-n, top - e), (e - n, top), (n - e, top), (n, top - e), (n, f)], x0, x1)
        fin = fin.intersect(prism("XZ", [(x0, f), (x0, top - e), (x0 + e, top), (x1 - e, top), (x1, top - e), (x1, f)], -n, n))
        for x in (x0 + 1.15, x0 + 2.25, x0 + 3.35):
            for y in (-1, 1):
                fin = fin.cut(slab([(x - .4, y*(n + .01)), (x, y*(n - .4)), (x + .4, y*(n + .01))], u, top + 1))
        for i in range(grooves):
            q = (x0 + x1)/2 + 1.1*(i - (grooves - 1)/2)
            fin = fin.cut(prism("XZ", [(q - .4, top + .01), (q, top - .4), (q + .4, top + .01)], -n - 1, n + 1))
        a, k, b, z0, z1 = GAP - B["reach"], B["nose"]/2, B["noseBevel"], B["noseBottom"], B["noseTop"]
        nose = prism("XZ", [(x0 + .1, z0), (a + b, z0), (a, z0 + b), (a, z1 - b), (a + b, z1), (x0 + .1, z1)], -k, k)
        nose = nose.intersect(slab([(x0 + .1, -k), (a + b, -k), (a, -k + b), (a, k - b), (a + b, k), (x0 + .1, k)], 0, 5))
        # shoulders: they grow out of the fin at 45 degrees, so they print without support
        h, w = B["shoulderHalf"], self.w0 - .25
        sh = self._shoulder(x0, x1, 0, 0, f, B["shoulderEdge"] + h - n)
        sh = sh.intersect(slab([(x0, -h), (w, -h), (w + h - n, -n), (w + h - n, n), (w, h), (x0, h)], 0, 9))
        r = self._ridge(self.mid, f + .01, F - B["ridge"] - click, 0, B["ridgeStop"], -.01, B["ridgeHalf"]) if ridge else []
        # a squashed first layer at the outer face may not rub on the floor
        c = B["footRelief"]
        foot = prism("XZ", [(x1 - c, f), (x1 + 1, f + c + 1), (x1 + 1, f - 1), (x1 - c, f - 1)], -n - 1, n + 1)
        return s.fuse(fin, nose, sh, *r).cut(foot).clean().translate(V(pull, 0, 0))


def spring(extra=0.0):
    """Two wings as cantilevers from the fin to their held ends. Force in N, strain in percent; friction 0.35, stiffness 2000 N/mm2."""
    t, ln = B["thick"], B["half"] - .4 - B["fin"]/2
    d = max(0., B["ridge"] - B["endGap"]*2**.5 + extra)
    f = 2*3*2000*(B["depth"]*t**3/12)*d/ln**3
    k = math.tan(math.radians(B["ridgeStop"]))
    return dict(bend_mm=round(d, 2), strain_pct=round(150*t*d/ln**2, 2), push_N=round(f*1.35/.65, 1), pull_out_N=round(f*(k + .35)/(1 - .35*k), 1))

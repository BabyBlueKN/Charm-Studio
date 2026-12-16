"""The captive thumb bolt: the thumb bolt's action, in a slot that is closed at both ends, so it cannot be pulled out of the cutter.

Frame as in parts.py: z = 0 is the pressing face, the hand at z < 0, the blade at +z.
Two parts. The slider (nose, block, two spring wings) is laid into a closed pocket from the blade side, nose first through the window.
The button, with a thick post, goes through the slot from the hand's side; its tenon is glued into the slider. After that the post meets solid
plastic at both ends of its travel. The wings only make the click, they hold nothing in place.
Print: cutter as always; slider flat, blade side on the bed, so nose and wings bend along the layers; button with its grip face on the bed.
All heights are whole layers of 0.16 on a first layer of 0.2.
"""
import cadquery as cq
import numpy as np
from scipy.spatial import ConvexHull

from parts import GAP, HOME, P, V, box, slab
from thumb import prism

B = {**P["thumb"], **P["slider"]}
TAG, TRAVEL, REST, F = "-slider", B["travel"], HOME, B["floor"]
LOW = F + (B["stem"] - F)/2            # underside of the block; the button lies as far from the pressing face
TOP = LOW - B["stem"]                  # underside of the button


class Slider:
    def __init__(self, stand=B["stands"][0], gap=0.0):
        self.X0 = stand
        self.x0, self.x1 = stand + .15, stand + .15 + B["depth"]
        self.p0, self.p1 = self.x0 + .05, self.x0 + .05 + B["postDepth"]
        self.slot0, self.slot1 = self.p0 - .15, self.p1 + TRAVEL + B["stop"]
        self.back = self.x1 + TRAVEL + B["stop"] + .15            # end of the pocket: the post stops first
        self.X1 = self.back + B["outerWall"]
        self.mid = (self.x0 + self.x1)/2

    def body(self, wall_pts):
        e, c = B["earWidth"]/2, B["corner"]
        pts = np.array([(self.X0, -e), (self.X1 - c, -e), (self.X1, -e + c), (self.X1, e - c), (self.X1 - c, e), (self.X0, e), *wall_pts])
        return slab(pts[ConvexHull(pts).vertices], 0, B["earThickness"])

    @staticmethod
    def _ridge(x, top, bottom, grow, y0, y1):
        f, h = .15 + grow, top - bottom
        pts = [(x - f - h, top), (x - f, bottom), (x + f, bottom), (x + f + h, top)]
        return [prism("XZ", pts, *q) for q in ((y0, y1), (-y1, -y0))]

    def cuts(self):
        w, n, k = B["half"] + B["sideGap"], B["post"]/2 + B["neckGap"], B["nose"]/2 + B["windowGap"]
        y0 = B["half"] - B["ridgeLength"] - .4
        out = [box(self.X0, self.back, -w, w, F, 6), box(self.slot0, self.slot1, -n, n, -1, F + .1), box(-.2, self.X0 + .2, -k, k, F, B["roof"])]
        return out + [r for x in (self.mid, self.mid + TRAVEL) for r in self._ridge(x, F + .001, B["grooveFloor"], .08, y0, w)]

    def slide(self, ridge=True, extra=0.0):
        """`extra`: added to the ridges, one layer for the firm click."""
        x0, x1, h, s, c, z1 = self.x0, self.x1, B["half"], B["shoulder"]/2, B["tipCorner"], LOW + B["block"]
        wings = slab([(x0, -h), (x1 - c, -h), (x1, -h + c), (x1, h - c), (x1 - c, h), (x0, h)], z1 - B["thick"], z1)
        # the wing grows out of the block with a 45 degree corner, where it bends most
        r = B["rootFillet"]
        root = prism("YZ", [(-s - r, z1 - B["thick"] + .01), (-s, z1 - B["thick"] - r), (s, z1 - B["thick"] - r), (s + r, z1 - B["thick"] + .01)], x0, x1)
        a, k, b = GAP - B["reach"], B["nose"]/2, B["noseBevel"]
        nose = prism("XZ", [(x0 + .1, LOW), (a + b, LOW), (a, LOW + b), (a, z1 - b), (a + b, z1), (x0 + .1, z1)], -k, k)
        nose = nose.intersect(slab([(x0 + .1, -k), (a + b, -k), (a, -k + b), (a, k - b), (a + b, k), (x0 + .1, k)], 0, 9))
        ridges = self._ridge(self.mid, z1 - B["thick"] + .01, LOW - B["ridge"] - extra, 0, h - B["ridgeLength"] - .1, h - .1) if ridge else []
        ridges = [q.intersect(box(x0, x1, -h, h, 0, 9)) for q in ridges]
        g = B["glue"]
        hole = box(self.p0 + B["tenonFrom"] - g, self.p0 + B["tenonFrom"] + B["tenonDepth"] + g, -B["tenon"]/2 - g, B["tenon"]/2 + g, 0, 9)
        s_ = wings.fuse(root, box(x0, x1, -s, s, LOW, z1), nose, *ridges).cut(hole)
        if extra:          # a dimple on the blade side marks the firm one
            s_ = s_.cut(cq.Solid.makeCylinder(.5, .5, V(self.mid, s - .8, z1 - .4)))
        return s_.clean()

    def button(self, height=B["buttonHeight"], grooves=2):
        u, g, i, o = TOP - height, B["button"]/2, B["buttonInner"], B["buttonInner"] + B["buttonDepth"]
        e = B["buttonEdge"]
        b = cq.Workplane("XY", origin=((i + o)/2, 0, u)).rect(o - i, 2*g).extrude(height).edges("|Z").fillet(B["buttonRound"]).faces("<Z").edges().chamfer(e).val()
        for j in range(grooves):
            q = (i + o)/2 + 1.3*(j - (grooves - 1)/2)
            b = b.cut(prism("XZ", [(q - .35, u - .01), (q, u + .35), (q + .35, u - .01)], -g - 1, g + 1))
        post = box(self.p0, self.p1, -B["post"]/2, B["post"]/2, TOP - .1, LOW)
        tenon = box(self.p0 + B["tenonFrom"], self.p0 + B["tenonFrom"] + B["tenonDepth"], -B["tenon"]/2, B["tenon"]/2, LOW - .1, LOW + B["block"] - .04)
        return b.fuse(post, tenon).clean()

    def bolt(self, pull=0.0, ridge=True, height=B["buttonHeight"]):
        """Both parts together, as glued."""
        return self.slide(ridge).fuse(self.button(height)).translate(V(pull, 0, 0))


def spring(extra=0.0):
    """As in thumb.py; the click now has 45 degrees on every side. `stop_N`: pull at the button that should break the post, across its layers."""
    t, ln = B["thick"], B["half"] - .1 - B["ridgeLength"]/2 - B["shoulder"]/2
    d = max(0., B["ridge"] - (B["stem"] - F) + extra)
    f = 2*3*2000*(B["depth"]*t**3/12)*d/ln**3
    w = B["post"]*B["postDepth"]**2/6
    return dict(bend_mm=round(d, 2), strain_pct=round(150*t*d/ln**2, 2), push_N=round(f*1.35/.65, 1), stop_N=round(21*w/(F/2 - TOP + B["buttonHeight"]/2)))

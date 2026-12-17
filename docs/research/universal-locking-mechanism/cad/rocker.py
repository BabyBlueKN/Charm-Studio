"""A rocker hidden under the cutter's rim. Seen from above it lies along the rim and tips about a pin: press one end in and the nose goes through the wall
into the stamp; press the other end in and it comes out. Coordinates of a round cutter: its axis at (0, 0), the notch of the stamp at angle 0, z as in parts.py.
`R` is the stamp's radius; a very large one stands for a straight edge.
"""
import math

import cadquery as cq
import numpy as np
from scipy.spatial import ConvexHull

from parts import GAP, P, V, WALL, box, slab

K = P["rocker"]
GRIP = math.radians


class Rocker:
    def __init__(self, R=22.5, bump=K["bump"]):
        self.R, self.bump, self.rp = R, bump, R + K["pivotAt"]
        self.phi = K["noseArm"]/self.rp
        self.end = self.phi + K["tabArm"]/self.rp
        self.start = -(K["nose"]/2 + .3)/self.rp
        self.pivot = (self.rp*math.cos(self.phi), self.rp*math.sin(self.phi))
        self.turn = next(t for t in np.arange(5, 30, .1) if self.tip(t) >= GAP + .1)          # degrees from shut to open

    # -- plan ------------------------------------------------------------------------------------------------
    def spin(self, pts, t):
        a, (px, py) = GRIP(t), self.pivot
        return [(px + (x - px)*math.cos(a) - (y - py)*math.sin(a), py + (x - px)*math.sin(a) + (y - py)*math.cos(a)) for x, y in pts]

    def nose_pts(self):
        tip, k, b, R = self.R + GAP - K["reach"], K["nose"]/2, .5, self.R
        return [(R + 3.2, -k), (tip + b, -k), (tip, -k + b), (tip, k - b), (tip + b, k), (R + 3.2, k)]

    def tip(self, t):
        return min(math.hypot(x, y) for x, y in self.spin(self.nose_pts(), t)) - self.R

    def line(self, a):
        """Middle of the arm when shut, as a distance from the stamp's edge."""
        near, mid = WALL + K["wallGap"] + K["width"]/2, K["pivotAt"]
        far = K["edge"] + K["padOver"] - K["width"]/2
        return near + (mid - near)*(a - 0)/self.phi if a < self.phi else mid + (far - mid)*(a - self.phi)/(self.end - self.phi)

    def band(self, a, b, n=24):
        g, w = np.linspace(a, b, n), K["width"]/2
        at = lambda q, s: ((self.R + self.line(q) + s*w)*math.cos(q), (self.R + self.line(q) + s*w)*math.sin(q))
        return [at(q, -1) for q in g] + [at(q, 1) for q in g[::-1]]

    def local(self, x, y):
        """A point beside the pivot: x outwards, y along the rim."""
        c, s = math.cos(self.phi), math.sin(self.phi)
        return self.pivot[0] + x*c - y*s, self.pivot[1] + x*s + y*c

    def at_pivot(self, shape):
        return shape.rotate(V(0, 0, 0), V(0, 0, 1), math.degrees(self.phi)).translate(V(*self.pivot, 0))

    # -- parts -----------------------------------------------------------------------------------------------
    def rocker(self, turn=0.0, dimples=True):
        w = lambda mm: mm/self.rp
        low, hx, hy = K["low"], K["hubHalfX"], K["hubHalfY"]
        s = slab(self.band(self.start, self.phi), low, K["armHigh"]).fuse(slab(self.nose_pts(), low, K["noseHigh"]),
            slab(self.band(self.phi, self.end), low, low + K["tabThick"]), *[slab(self.band(q, q + w(K["pad"]), 8), low, K["padHigh"]) for q in (self.start, self.end - w(K["pad"]))])
        hub = lambda y0, y1, z0, z1: self.at_pivot(slab([(-hx, y0), (hx - 1.2, y0), (hx, -.6), (hx, y1), (1.2 - hx, y1), (-hx, .6)], z0, z1))          # two corners off: they would touch the wall
        s = s.fuse(hub(-hy, hy, low, K["hubHigh"]))
        # under the hub the rim is thicker, for the pin's head: a bridge between the two arms
        s = s.cut(self.at_pivot(box(-9, 9, -hy - .35, hy + .35, 0, K["hubLow"])))
        s = s.fuse(hub(-hy - 1.2, hy + .4, K["hubLow"], K["armHigh"]))          # the arms grow into the hub
        g = K["pinGap"]
        s = s.cut(self.at_pivot(box(-K["pinX"]/2 - g, K["pinX"]/2 + g, -K["pinY"]/2 - g, K["pinY"]/2 + g, 0, 9)))
        if dimples:
            for t in (0, self.turn):
                x, y = self.bump_at(-t)
                s = s.cut(self.cone(x, y, .12, 1))
        # trimmed where it would touch the wall, shut and open; the nose is left alone
        keep = slab(self.nose_pts(), K["low"], K["noseHigh"])
        wall = self.sector(self.R - 3, self.R + WALL + .12, self.start - .2, self.end + .2, 0, 20)
        for t in (0, -self.turn):
            s = s.cut(wall.rotate(V(*self.pivot, 0), V(*self.pivot, 1), t))
        s = s.fuse(keep)
        s = s.clean()
        return s.rotate(V(*self.pivot, 0), V(*self.pivot, 1), turn) if turn else s

    def bump_at(self, t=0.0):
        """Place of the bump on the rim: under the middle of the arm half way. With `t`: the same, seen from the rocker turned by -t."""
        a = self.phi + K["bumpAt"]/self.rp
        r = self.R + self.line(a)
        mid = self.spin([(r*math.cos(a), r*math.sin(a))], self.turn/2)
        return self.spin(mid, t)[0]

    def cone(self, x, y, grow=0.0, up=0):
        """The bump stands on the roof; its sides slope 45 degrees."""
        h, f = self.bump, K["bumpFlat"] + grow
        z = K["roof"]
        if up:
            return cq.Solid.makeCone(f + h + .1, f, h + .1, V(x, y, z), V(0, 0, 1))
        return cq.Solid.makeCone(f + h, f, h, V(x, y, z), V(0, 0, 1))

    def pin(self, turn=0.0, hooks=True):
        """Printed lying on its side, so the prongs bend along the layers."""
        hx, hy, top = K["pinX"]/2, K["pinY"]/2, K["hubHigh"] + .1
        yz = lambda pts: cq.Workplane("YZ", origin=(-hx, 0, 0)).polyline(pts).close().extrude(2*hx).val()
        h = K["head"]/2
        s = yz([(-h, .05), (h, .05), (h, K["headThick"]), (-h, K["headThick"])]).fuse(box(-hx, hx, -hy, hy, .5, top + .1))
        if hooks:
            k, e = hy + K["hook"], top + K["hookHigh"]
            s = s.fuse(yz([(-hy, top - .2), (-hy, top), (-k, top), (-k, top + .2), (-hy + .35, e), (hy - .35, e), (k, top + .2), (k, top), (hy, top), (hy, top - .2)]))
        s = s.cut(box(-9, 9, -K["slit"]/2, K["slit"]/2, K["headThick"] + .4, 20))
        s = self.at_pivot(s.clean())
        return s.rotate(V(*self.pivot, 0), V(*self.pivot, 1), turn) if turn else s

    def key(self, turn=0.0):
        """Fills the slit between the prongs, so that the hooks cannot close again. A bit of 1.75 filament does the same."""
        a, b, t, x = K["headThick"] + .5, K["hubHigh"] + .1 + K["hookHigh"], K["slit"]/2, K["pinX"]/2 - .1
        s = cq.Workplane("YZ", origin=(-x, 0, 0)).polyline([(-t + .3, a), (t - .3, a), (t, a + 1), (t, b), (-t, b), (-t, a + 1)]).close().extrude(2*x).val()
        s = self.at_pivot(s)
        return s.rotate(V(*self.pivot, 0), V(*self.pivot, 1), turn) if turn else s

    # -- cutter ----------------------------------------------------------------------------------------------
    def sector(self, r0, r1, a, b, z0, z1, n=40):
        g = np.linspace(a, b, n)
        return slab([(r0*math.cos(q), r0*math.sin(q)) for q in g] + [(r1*math.cos(q), r1*math.sin(q)) for q in g[::-1]], z0, z1)

    def ear(self):
        """The rim a little wider along the rocker, with sloping ends."""
        e, w, R = K["edge"], 1/self.rp, self.R
        g = np.linspace(self.start - 1.5*w, self.end + 2*w, 40)
        ring = lambda q, d: ((R + d)*math.cos(q), (R + d)*math.sin(q))
        return slab([ring(q, WALL - .5) for q in np.linspace(g[0] - 4*w, g[-1] + 4*w, 40)] + [ring(g[-1] + 4*w, WALL + K["rim"] - .1)] + [ring(q, e) for q in g[::-1]] + [ring(g[0] - 4*w, WALL + K["rim"] - .1)], 0, 2.5)

    def cuts(self):
        w, R = 1/self.rp, self.R
        pocket = self.sector(R + WALL, R + 30, self.start - .9*w, self.end + 2.6*w, K["roof"], 20)
        hx, hy = 9, K["hubHalfY"] + .1
        pocket = pocket.cut(self.at_pivot(box(-hx, hx, -hy + .25, hy - .25, 0, K["boss"])))
        swept = [p for t in np.linspace(0, self.turn, 9) for p in self.spin(self.nose_pts(), t)]
        hull = np.array(swept)[ConvexHull(swept).vertices]
        mid, g = hull.mean(0), K["window"]
        wide = [tuple(p + (p - mid)/np.linalg.norm(p - mid)*g*1.3) for p in hull]
        window = slab(wide, K["roof"], K["noseHigh"] + .2).intersect(self.sector(R - 9, R + WALL + .1, -.5 if R < 100 else -20*w, .5 if R < 100 else 20*w, 0, 9))
        hole = cq.Solid.makeCylinder(math.hypot(K["pinX"], K["pinY"])/2 + K["hole"], 9, V(*self.pivot, -1))
        h, t = K["head"]/2 + .15, K["pinX"]/2 + .12
        slot = None
        for q in np.linspace(0, self.turn, 7):          # the head turns with the rocker
            b = self.at_pivot(box(-t, t, -h, h, -1, K["headThick"] + .1)).rotate(V(*self.pivot, 0), V(*self.pivot, 1), q)
            slot = b if slot is None else slot.fuse(b)
        return [pocket, window, hole, slot.clean()]

    def bumps(self):
        return self.cone(*self.bump_at())


def click(bump=K["bump"], mu=.35):
    """The thin arm bends away from the rim over the bump. Beam from the hub to the bump, E 2000."""
    ln, t, play = K["bumpAt"] - K["hubHalfY"] - .4, K["tabThick"], K["low"] - K["roof"]
    d = max(bump - play, 0)
    f = 3*2000*(K["width"]*t**3/12)/ln**3*d
    side = f*(1 + mu)/(1 - mu)
    return dict(bump_mm=bump, bend_mm=round(d, 2), strain_pct=round(150*t*d/ln**2, 2), press_at_pad_N=round(side*K["bumpAt"]/(K["tabArm"] - K["pad"]/2), 1))


def pin_strain():
    t, ln = (K["pinY"] - K["slit"])/2, K["hubHigh"] - K["headThick"] - .4
    return round(150*t*K["hook"]/ln**2, 2)

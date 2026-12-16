"""Geometry of the three finalists. Research CAD only: the program does not use it and nothing has been printed.

Frame of one site: the origin is on the stamp's edge at the nub, +X points out of the cookie, +Y along the edge,
z = 0 is the cutter's pressing face, which lies on the print bed, and +z points to the blade. The stamp prints the
same way up, with its rear face on the bed; in the cutter that rear face sits `home` above z = 0.
"""
import json
import math
from pathlib import Path

import cadquery as cq
import numpy as np
from scipy.spatial import ConvexHull

HERE = Path(__file__).resolve().parents[1]
P = json.loads((HERE/"data/params.json").read_text())
C, N, S, I, K = P["click"], P["notch"], P["slide"], P["pod"], P["cutter"]
GAP = K["clearance"]
WALL = GAP + K["wall"]
LIP = WALL + K["lipExtension"]
HOME = P["home"]["rearBelowRim"]
NUB_Z = HOME + N["centreFromRear"]
DEEP = C["innerSlot"] + C["arm"] + C["outerSlot"] + C["rim"]
T0, T1 = -(C["nubWidth"]/2 + C["endGap"] + C["endWall"]), C["armLength"] + C["rootLand"]
V = cq.Vector
EPS = 1e-3


def slab(pts, z0, z1):
    """Straight extrusion of a plan outline."""
    return cq.Workplane("XY", origin=(0, 0, z0)).polyline([(float(x), float(y)) for x, y in pts]).close().extrude(z1 - z0).val()


def box(x0, x1, y0, y1, z0, z1):
    return cq.Solid.makeBox(x1 - x0, y1 - y0, z1 - z0, V(x0, y0, z0))


def along_y(pts, y0, y1):
    """Extrude an (x, z) profile from y0 to y1."""
    w = cq.Workplane("XZ", origin=(0, y0, 0)).polyline(pts).close().extrude(-(y1 - y0)).val()
    return w


def vol(a, b):
    v = a.intersect(b)
    return 0.0 if v is None else sum(abs(s.Volume()) for s in v.Solids())


def put(shape, site):
    """Move a shape from a site's frame onto a whole cutter."""
    if site.get("hand", 1) < 0:
        shape = shape.mirror("XZ")
    return shape.rotate(V(0, 0, 0), V(0, 0, 1), site["angle"]).translate(V(*site["p"], 0))


# ---- the stamp's side: one small notch, the same for all three ------------------------------------------------
def notch_tool(width=N["widthAtRoot"], depth=N["depth"]):
    """V-shaped notch in the stamp's edge, in print position (rear face z = 0). Both flanks are 45 degrees: no support."""
    h, zc, o = N["rootHalf"], N["centreFromRear"], 0.6
    return along_y([(-depth, zc - h), (-depth, zc + h), (o, zc + h + depth + o), (o, zc - h - depth - o)], -width/2, width/2)


# ---- the nub --------------------------------------------------------------------------------------------------
def nub_profile(reach, z=NUB_Z, back=0.0):
    """(x, z) profile: from the bore inward to a blunt tip, 45 degrees both ways."""
    h, x = C["tipHalf"], GAP + back
    return [(x, z - h - reach), (GAP, z - h - reach), (GAP - reach, z - h), (GAP - reach, z + h), (GAP, z + h + reach), (x, z + h + reach)]


class Click:
    """A spring finger in the cutter's lip. `stand` and `tilt` suit the edge; the spring itself never changes."""

    def __init__(self, stand=WALL, tilt=0.0, p=None):
        self.c = {**C, **(p or {})}
        self.stand, self.tilt = stand, math.radians(tilt)
        self.h = self.c["armHeight"]

    def at(self, t, o):
        a = self.tilt
        return self.stand + o*math.cos(a) - t*math.sin(a), t*math.cos(a) + o*math.sin(a)

    def band(self, t0, t1, o0, o1, z0, z1):
        return slab([self.at(t0, o0), self.at(t0, o1), self.at(t1, o1), self.at(t1, o0)], z0, z1)

    @property
    def lay(self):
        c = self.c
        i = c["innerSlot"]
        return i, i + c["arm"], i + c["arm"] + c["outerSlot"], i + c["arm"] + c["outerSlot"] + c["rim"]

    def body(self, wall_pts):
        """The ear to add to the cutter: module outline joined to points inside the cutter's wall."""
        d = self.lay[3]
        pts = np.array([self.at(T0, 0), self.at(T0, d), self.at(self.c["armLength"] + self.c["rootLand"], d), self.at(self.c["armLength"] + self.c["rootLand"], 0), *wall_pts])
        return slab(pts[ConvexHull(pts).vertices], 0, self.h)

    def cuts(self):
        """Everything taken out of the cutter: the top of the lip over the module, three slots and the window for the nub."""
        c, (i, a, s, d), h, w = self.c, self.lay, self.h, self.c["nubWidth"]/2
        free, L, r = -w - c["endGap"], c["armLength"], c["bedRelief"]
        top = self.band(T0, L + c["rootLand"], 0, d + 4, h, K["lipHeight"] + 1)
        out = [top]
        for g, z0, z1 in ((0, -1, h + 1), (r, -1, c["bedReliefHeight"])):
            out += [self.band(free - g, L + g, -g, i + g, z0, z1), self.band(free - g, L + g, a - g, s + g, z0, z1), self.band(free - g, -w + g, -g, s + g, z0, z1)]
        # round slot ends at the root, where the arm bends most
        for o0, o1 in ((0, i), (a, s)):
            x, y = self.at(L, (o0 + o1)/2)
            out.append(cq.Solid.makeCylinder((o1 - o0)/2, h + 2, V(x, y, -1)))
        y = w + c["windowSide"]
        out.append(box(-0.2, self.at(0, i/2)[0], -y, y, -1, c["windowHeight"]))
        # the place of the finger itself: `finger` is a solid of its own here, so that it can be bent
        out.append(self.band(free, L, -0.01, s, -1, h + 1))
        return out

    def finger(self, defl=0.0):
        """Arm and nub, bent outward by `defl` at the nub; the curve is the textbook one for an end load."""
        c, (i, a, _, _), w, L = self.c, self.lay, self.c["nubWidth"]/2, self.c["armLength"]
        shape = lambda t: (lambda u: defl*(3*L*u*u - u**3)/(2*L**3))(L - t) if t >= 0 else defl*(1 - 1.5*t/L)
        ts = [-w, -w/2, 0] + [L*k/16 for k in range(1, 17)]
        r, zr = c["bedRelief"], c["bedReliefHeight"]
        def plan(g):
            t = [ts[0] + g] + ts[1:]
            return [self.at(q, i + g + shape(q)) for q in t] + [self.at(L + 0.3, i + g), self.at(L + 0.3, a - g)] + [self.at(q, a - g + shape(q)) for q in reversed(t)]
        arm = slab(plan(r), 0, zr).fuse(slab(plan(0), zr, self.h))
        x1 = self.at(0, i + c["arm"]*0.6)[0]
        z = NUB_Z
        stub = box(GAP, x1, -w, w, 0, self.h).fuse(along_y(nub_profile(c["reach"], z, 0.2), -w, w))
        stub = stub.cut(box(GAP - 2, GAP + 0.0, -w - 1, w + 1, self.h, 9))
        if defl:
            pivot = self.at(0, i)
            turn = math.degrees(math.atan(1.5*defl/L))
            stub = stub.rotate(V(*pivot, 0), V(*pivot, 1), turn).translate(V(defl*math.cos(self.tilt), defl*math.sin(self.tilt), 0))
        return arm.fuse(stub).clean()


# ---- slide: a bolt that the thumb pushes in -------------------------------------------------------------------
class Slide:
    """Channel with leaning sides on the blade side of an ear; a flat bolt snaps between open and shut."""

    def __init__(self, stand=S["stands"][0], p=None):
        """`stand`: where the channel starts, outward from the stamp's edge. The bolt's nose grows with it."""
        self.s = {**S, **(p or {})}
        self.X0, self.X1 = stand, stand + S["earOuter"] - WALL

    def plan(self, g, z):
        """Half width of the bolt (g = 0) or its channel (g = clearance) at a height above the channel floor."""
        return (S["plateBottom"] + (S["plateTop"] - S["plateBottom"])*z/S["height"])/2 + g

    def body(self, wall_pts):
        e = S["earWidth"]/2
        pts = np.array([(self.X0, -e), (self.X1 - 1.5, -e), (self.X1, -e + 1.5), (self.X1, e - 1.5), (self.X1 - 1.5, e), (self.X0, e), *wall_pts])
        return slab(pts[ConvexHull(pts).vertices], 0, S["earThickness"])

    def _prism(self, x0, x1, g, z0, z1):
        a, b = self.plan(g, 0), self.plan(g, z1 - z0)
        return cq.Workplane("YZ", origin=(x0, 0, 0)).polyline([(-a, z0), (a, z0), (b, z1), (-b, z1)]).close().extrude(x1 - x0).val()

    def cuts(self):
        f, g, e = S["floor"], self.s["clearance"], S["earWidth"]/2
        out = [box(self.X0, self.X1 + 3, -e, e, S["earThickness"], K["lipHeight"] + 1), self._prism(self.X0, self.X1 + 1, g, f, f + S["height"] + g + 0.6)]
        w = S["noseWidth"]/2 + 0.4
        out.append(box(-0.2, self.X0 + 0.2, -w, w, f, f + S["height"] + 0.5))
        # two pairs of dents in the channel's sides: shut and open
        for x in (self.X0 + 1.45, self.X0 + 1.45 + S["travel"]):
            for s in (1, -1):
                out.append(cq.Solid.makeCylinder(S["dentRadius"], S["height"] + 0.9, V(x, s*(self.plan(S["clearance"], 0) + S["bump"] - S["bumpRadius"]), f)))
        return out

    def bolt(self, pull=0.0, squeeze=0.0):
        """`pull` 0 is shut, `travel` is open. `squeeze` bends the two side arms inward at their dents."""
        f, g, h, zc = S["floor"], S["clearance"], S["height"], S["floor"] + g_z()
        x0, x1 = self.X0 + 0.3, self.X1 + S["gripOut"]
        plate = self._prism(x0, x1, 0, f + 0.1, f + 0.1 + h)
        xa, slot, t = x0 + S["armLength"] + 1.2, S["armSlot"], S["arm"]
        for s in (1, -1):
            y = self.plan(0, 0)
            # the arm is free at the nose end and follows the leaning side; its inner slot runs to the root
            inner = [(x0 - 1, s*(self.plan(0, h) - t)), (xa, s*(self.plan(0, h) - t)), (xa, s*(self.plan(0, h) - t - slot)), (x0 - 1, s*(self.plan(0, h) - t - slot))]
            plate = plate.cut(slab(inner, f, f + h + 1))
            bump = cq.Solid.makeCylinder(S["bumpRadius"], h, V(x0 + 1.15, s*(self.plan(g, 0) + S["bump"] - S["bumpRadius"] - squeeze), f + 0.1))
            lean = self._prism(x0, x1, g + S["bump"], f + 0.1, f + 0.1 + h)
            plate = plate.fuse(bump.intersect(lean))
        w = S["noseWidth"]/2
        nose = box(GAP, x0 + 0.5, -w, w, f + 0.1, f + 0.1 + h)
        r, q = S["noseReach"], C["tipHalf"]
        tip = along_y([(GAP + 0.2, zc - q - r), (GAP, zc - q - r), (GAP - r, zc - q), (GAP - r, zc + q), (GAP, zc + q + r), (GAP + 0.2, zc + q + r)], -w, w)
        tip = tip.intersect(box(-3, 3, -5, 5, f + 0.1, f + 0.1 + h))
        grip = box(x1 - 1.4, x1, -self.plan(0, h) + 0.3, self.plan(0, h) - 0.3, f + 0.1, f + 0.1 + h + 0.8)
        return plate.fuse(nose, tip, grip).clean().translate(V(pull, 0, 0))


def g_z():
    """Height of the bolt's nose centre above the channel floor."""
    return 0.1 + S["height"]/2


SLIDE_HOME = S["floor"] + g_z() - N["centreFromRear"]


# ---- insert: the click finger as a part of its own ----------------------------------------------------------------
class Insert(Click):
    """The same finger in a small frame that slides into the lip from outside on two V-shaped rails
    and is kept there by a 3 mm bit of filament pushed into a hole on the seam."""

    @property
    def span(self):
        return T0, self.c["armLength"] + I["rootBlock"]

    def _rail(self, t, side, g, o0, o1):
        """Ridge on one end face of the frame, 45 degrees both ways, so it prints without support either way up."""
        k, z = I["tongue"], self.h/2
        q = [(t, z - k - g), (t + side*(k + g), z), (t, z + k + g)]
        q = [(t - side*0.3, z - k - g), *q, (t - side*0.3, z + k + g)]
        w = cq.Workplane("YZ").polyline(q).close().extrude(o1 - o0).val().translate(V(self.stand + o0, 0, 0))
        return w.rotate(V(self.stand, 0, 0), V(self.stand, 0, 1), math.degrees(self.tilt))

    def key(self, d=I["key"]):
        """A bit of filament through a hole on the seam: the only thing that stops the insert from sliding out again."""
        return cq.Solid.makeCylinder(d/2, self.h, V(*self.at(self.span[1] + I["fit"]/2, 2.6), 0))

    def _keyhole(self):
        return cq.Solid.makeCylinder(I["keyHole"]/2, self.h + 2, V(*self.at(self.span[1] + I["fit"]/2, 2.6), -1))

    def body(self, wall_pts):
        a, b = self.span
        e = I["fit"] + I["tongue"] + I["cheek"]
        d = self.lay[3] + 0.2
        pts = np.array([self.at(a - e, 0), self.at(a - e, d), self.at(b + e, d), self.at(b + e, 0), *wall_pts])
        return slab(pts[ConvexHull(pts).vertices], 0, self.h)

    def cuts(self):
        a, b = self.span
        g, d, w = I["fit"], self.lay[3], self.c["nubWidth"]/2 + self.c["windowSide"]
        e = g + I["tongue"] + I["cheek"]
        return [self.band(a - e, b + e, 0, d + 5, self.h, K["lipHeight"] + 1), self.band(a - g, b + g, 0.0, d + 3, -1, self.h + 1),
                self._rail(a - g, -1, 0, 0.0, d + 3), self._rail(b + g, 1, 0, 0.0, d + 3), box(-0.2, self.at(0, 0.3)[0], -w, w, -1, self.c["windowHeight"]), self._keyhole()]

    def part(self, defl=0.0, out=0.0):
        c, (i, a, s, d), w = self.c, self.lay, self.c["nubWidth"]/2
        t0, t1 = self.span
        z0 = 0.0
        frame = self.band(t0, t1, i, d, z0, self.h)
        frame = frame.fuse(self.band(c["armLength"], t1, 0.2, d, z0, self.h), self._rail(t0, -1, 0, i, d), self._rail(t1, 1, 0, 0.6, d))
        free, r = -w - c["endGap"], c["bedRelief"]
        for g, zb in ((0, self.h + 1), (r, c["bedReliefHeight"])):
            frame = frame.cut(self.band(free - g, c["armLength"] + g, a - g, s + g, -1, zb), self.band(free - g, -w + g, -1, s + g, -1, zb), self.band(t0 - 2, c["armLength"] + g, -2, i + g, -1, zb))
        frame = frame.cut(self.band(free, c["armLength"], i - 0.01, a + 0.01, -1, self.h + 1))
        return frame.cut(self._keyhole()).fuse(self.finger(defl)).clean().translate(V(out, 0, 0))

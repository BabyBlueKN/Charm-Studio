"""Plate 10: different locks side by side in one ring, all for the stamps of plates 5 to 8. Frame as in parts.py: z = 0 is the pressing face, the hand at z < 0, the blade at +z.

A  Stopper   the one-piece thumb bolt of plate 5, with a low button and a stopper behind it
B  Switch    one-piece slider, a separate horseshoe spring that hugs it, and a forked cover
C  Dial      a round knob with a crank pin moves the bolt; at both ends the pin stands at its dead point, so the bolt cannot push the knob round
D  Lever     the same with a longer handle
B, C and D share one socket. Its cover slides in from outside, under the button or knob, on V rails, and clicks. The cover never carries the push along the slide.
"""
import math

import cadquery as cq
import numpy as np
from scipy.spatial import ConvexHull

from parts import GAP, P, V, box, slab
from thumb import B as TB, LOW as TLOW, F as TF, Thumb, prism

O = P["options"]
TRAVEL, X0, XP = O["travel"], O["front"], O["back"]
X1 = XP + O["earWall"]
Z0, Z1 = O["noseLow"], O["noseHigh"]


def cyl(r, x, y, z0, z1):
    return cq.Solid.makeCylinder(r, z1 - z0, V(x, y, z0))


def cone(r0, r1, x, y, z0, z1):
    return cq.Solid.makeCone(r0, r1, z1 - z0, V(x, y, z0))


def nose(to):
    tip, k, b = GAP - O["reach"], O["nose"]/2, O["bevel"]
    s = prism("XZ", [(to, Z0), (tip + b, Z0), (tip, Z0 + b), (tip, Z1 - b), (tip + b, Z1), (to, Z1)], -k, k)
    return s.intersect(slab([(to, -k), (tip + b, -k), (tip, -k + b), (tip, k - b), (tip + b, k), (to, k)], 0, 9))


def rail(half, r, t, g=0.0):
    """Cross-section (y, z) of the cover: a V along both edges. `g`: room all round, for the opening."""
    m, e = t/2, g*(2**.5)
    if g:
        return [(-half - .02, -1), (-half - g, -1), (-half - g, .1 - g*.4), (-half - r - e, m), (-half - g, t - .1 + g*.4), (-half - g, t + g), (half + g, t + g), (half + g, t - .1 + g*.4), (half + r + e, m), (half + g, .1 - g*.4), (half + g, -1)]
    return [(-half, 0), (-half, .1), (-half - r, m), (-half, t - .1), (-half, t), (half, t), (half, t - .1), (half + r, m), (half, .1), (half, 0)]


class Socket:
    """The ear on the cutter with its pocket: closed towards the blade, open to the hand and, for the cover, to the outside."""
    X1 = X1

    def body(self, wall_pts):
        e, c = O["earWidth"]/2, 1.3
        pts = np.array([(X0, -e), (X1 - c, -e), (X1, -e + c), (X1, e - c), (X1 - c, e), (X0, e), *wall_pts])
        return slab(pts[ConvexHull(pts).vertices], 0, O["earThickness"])

    def cuts(self):
        a, b, t, k = O["pocketTop"], O["pocketBottom"], O["lid"], O["nose"]/2 + O["window"]
        pocket = prism("YZ", [(-a, t), (-a, t + .25), (-b, O["ceiling"]), (b, O["ceiling"]), (a, t + .25), (a, t)], X0, XP)
        cover = prism("YZ", rail(O["lidHalf"], O["lidRidge"], t, O["lidGap"]), X0, 40)
        # over the cover the outer wall is a bridge: room for it to sag
        out = [pocket, cover, box(XP - .01, 40, -O["lidHalf"], O["lidHalf"], 0, t + .4), box(-.2, X0 + .1, -k, k, Z0 - .2, Z1 + .28)]
        for s in (-1, 1):          # catches for the cover's two hooks
            y = O["lidHalf"] + O["lidRidge"]
            out.append(slab([(X0 + .5, s*(y - .5)), (X0 + .5, s*(y + .2)), (X0 + .75, s*(y + O["lidHook"] + .15)), (X0 + 1.55, s*(y + O["lidHook"] + .15)), (X0 + 1.9, s*(y - .5))], -1, t + .05))
        return out


def lid(kind, slack=0.0):
    """The forked cover; on the bed it lies with its visible face down. `slack`: narrower on each side."""
    h, r, t = O["lidHalf"] - slack, O["lidRidge"], O["lid"]
    x0 = X0 + .12
    s = prism("YZ", rail(h, r, t), x0, X1)
    if kind == "switch":
        n, e = O["neck"]/2 + .15, O["neckFrom"] + O["neckDepth"] + TRAVEL + .2
        s = s.cut(box(-9, e, -n, n, -1, 9))
    else:
        c, q = O["dialAt"], O["shaft"]/2 + .15
        s = s.cut(box(-9, c, -q, q, -1, 9), cyl(q, c, 0, -1, 9))
        w, top = .8, t + .01          # the flange's sloping face runs in this countersink
        s = s.cut(prism("YZ", [(-q - w, top), (-q, top - w), (q, top - w), (q + w, top)], -9, c), cone(q, q + w, c, 0, top - w, top))
    for a in (-1, 1):
        y = h - O["lidArm"] + r
        s = s.cut(box(-9, XP - 2.2, *sorted((a*(y - .4), a*(y - .4 - O["lidSlit"]))), -1, 9))
        k = h + r
        hook = slab([(x0 + .6, a*(k - .6)), (x0 + .6, a*(k - .1)), (x0 + .95, a*(k + O["lidHook"])), (x0 + 1.3, a*(k + O["lidHook"])), (x0 + 1.6, a*(k - .1)), (x0 + 1.6, a*(k - .6))], .25, t - .25)
        s = s.fuse(hook)
    s = s.cut(box(X1 - .5, 40, -2, 2, -1, .5))          # for a fingernail, to pull the cover out again
    return s.clean()


# ---- B: switch ------------------------------------------------------------------------------------------------
HC = TRAVEL/2 - (O["click"] - O["lean"])/O["ramp"] - .1          # half of the hill's flat top
MIDHILL = O["bumpAt"] - TRAVEL/2


def switch(pull=0.0, hill=True, grooves=3):
    b, h, rr = O["bodyHalf"], O["hill"], O["rear"]
    f = X0 + .05
    s = nose(f + .5).fuse(box(f, rr, -b, b, O["bodyLow"], Z1))
    if hill:
        d = (h - b)/O["ramp"]
        for a in (-1, 1):
            s = s.fuse(slab([(MIDHILL - HC - d, a*b), (MIDHILL - HC, a*h), (MIDHILL + HC, a*h), (MIDHILL + HC + d, a*b), (MIDHILL + HC + d, a*(b - .5)), (MIDHILL - HC - d, a*(b - .5))], O["bodyLow"], Z1))
    n0, n1, top = O["neckFrom"], O["neckFrom"] + O["neckDepth"], -O["lift"]
    s = s.fuse(box(n0, n1, -O["neck"]/2, O["neck"]/2, top - .1, O["bodyLow"] + .1))
    c0, c1, g, u = n0 - O["capOver"], n1 + O["capOver"], O["cap"]/2, top - O["capHeight"]
    cap = prism("XZ", [(c0, top), (c0, top - .5), (c0 + 1.2, u), (c1 - .4, u), (c1, u + .4), (c1, top)], -g, g).intersect(prism("YZ", [(-g, top), (-g, u + 1), (-g + 1, u), (g - 1, u), (g, u + 1), (g, top)], c0, c1))
    for j in range(grooves):
        q = (c0 + c1)/2 + 1.6*(j - (grooves - 1)/2)
        cap = cap.cut(prism("XZ", [(q - .5, u - .01), (q, u + .5), (q + .5, u - .01)], -9, 9))
    return s.fuse(cap).clean().translate(V(pull, 0, 0))


def horseshoe(extra=0.0, marks=0, bumps=True):
    t, i = O["spring"] + extra, O["hill"] + O["springGap"]
    z0, z1, q = O["springLow"], Z1, XP - .05
    o, p = i + t, q - O["springBack"]
    x = O["bumpAt"]
    s = box(x - .6, q, -o, o, z0, z1).cut(box(-9, p, -i, i, -1, 9))
    for a in (-1, 1):
        s = s.fuse(slab([(p - .8, a*(i + .1)), (p - .8, a*i), (p, a*(i - .8)), (p + .1, a*(i - .8)), (p + .1, a*(i + .1))], z0, z1))          # thicker inner corner
        if bumps:
            e = O["hill"] - O["click"]
            w = (i - e)/O["ramp"]
            s = s.fuse(slab([(x - .1 - w, a*(i + .1)), (x - .1 - w, a*i), (x - .1, a*e), (x + .1, a*e), (x + .1 + w, a*i), (x + .1 + w, a*(i + .1))], z0, z1))
    for j in range(marks):
        s = s.cut(cyl(.45, q - .7, 1.2*(j - (marks - 1)/2), z1 - .4, z1 + 1))
    return s.clean()


def spring(extra=0.0, mu=.35):
    """Both arms of the horseshoe with its back, and the push along the slide included, in both directions. Thin beams, E 2000; the thicker corner is left out."""
    t, E, h, d, tb = O["spring"] + extra, 2000, Z1 - O["springLow"], O["click"], O["springBack"]
    axis, xb, m = O["hill"] + O["springGap"] + t/2, O["bumpAt"], 400
    root = XP - .05 - tb/2
    x = np.concatenate([np.linspace(xb, root, m), np.full(m, root)])
    y = np.concatenate([np.full(m, axis), np.linspace(axis, 0, m)])
    ds = np.hypot(np.diff(x), np.diff(y))
    x, y = (x[1:] + x[:-1])/2, (y[1:] + y[:-1])/2
    th = np.where(np.arange(len(x)) < m, t, tb)
    side, along, i = xb - x, y - (O["hill"] - d/2), h*th**3/12
    c11, c12 = (side*side*ds/i).sum()/E, (side*along*ds/i).sum()/E
    out = dict(arm_mm=round(t, 2), bend_mm=d, jams_only_if_push_ratio_above=round(float(abs(c11/c12)), 1), push_ratio_on_the_ramp=round((O["ramp"] + mu)/(1 - mu*O["ramp"]), 2))
    for way, sg in (("open", 1), ("shut", -1)):
        best, strain = 0, 0
        for u in np.linspace(.02, d, 60):
            s = O["ramp"]*min(1, (d - u)/.06)
            q = (s + mu)/(1 - mu*s)
            f = u/(c11 + sg*c12*q)
            if f <= 0:
                best = float("inf")
                break
            best = max(best, 2*f*q)
            strain = max(strain, float((abs(f*side + sg*f*q*along)*th/2/i/E).max()*100))
        out[way] = dict(click_N=round(float(best), 1), glide_N=round(float(2*d/(c11 + sg*c12*mu)*mu), 1), strain_pct=round(strain, 2))
    return out


# ---- C and D: dial and lever ----------------------------------------------------------------------------------
def slide_at(turn):
    """How far the bolt is drawn back when the knob is turned by `turn` degrees from shut."""
    return O["crank"]*(1 - math.cos(math.radians(turn)))


def bar(pull=0.0):
    c, r, w = O["dialAt"] - O["crank"], O["pin"]/2 + .1, O["crank"] + O["pin"]/2 + .15
    f, y, e = X0 + .05, w + 1.0, c + r + 1.35
    k = O["nose"]/2          # thick only where it reaches into the stamp: behind that it must pass under the dial
    s = nose(-.7).fuse(box(-.75, f + .1, -k, k, Z1 - O["yoke"], Z1), slab([(f, -y), (e - .8, -y), (e, -y + .8), (e, y - .8), (e - .8, y), (f, y)], Z1 - O["yoke"], Z1))
    return s.cut(box(c - r, c + r, -w, w, -1, 9)).clean().translate(V(pull, 0, 0))


def dial(turn=0.0, lever=False):
    """The crank pin points to the cookie when shut."""
    c, t, top, u = O["dialAt"], O["lid"], -O["lift"], -O["lift"] - O["capHeight"]
    r, f, k = O["shaft"]/2, O["flange"]/2, O["knob"]/2
    z = t + O["lift"]          # the flange's slope starts here minus its width
    s = cyl(r, c, 0, top - .1, z + .1).fuse(cone(r, f, c, 0, z - .7, z - .7 + (f - r)), cyl(f, c, 0, z - .7 + (f - r), Z1 - O["yoke"] - .12), cyl(O["pin"]/2, c - O["crank"], 0, 1.5, Z1))
    knob = cyl(k, c, 0, u, top)
    if lever:
        n = O["lever"]
        arm = slab([(c - 3.4, 0), (c + 3.4, 0), (c + 2.2, n - 1.2), (c + 1.2, n), (c - 1.2, n), (c - 2.2, n - 1.2)], u, top)
        knob = knob.fuse(arm)
    else:          # two hollows leave a ridge to hold between finger and thumb; a dot shows the crank
        for a in (-1, 1):
            knob = knob.cut(box(c - 9, c + 9, *sorted((a*1.5, a*9)), u - 1, u + 1.2).intersect(cyl(k - .9, c, 0, u - 1, u + 1.2)))
    s = s.fuse(knob)
    if not lever:
        s = s.cut(cyl(.6, c - 4.2, 0, u - .1, u + .4))
    return s.clean().rotate(V(c, 0, 0), V(c, 0, 1), turn)


# ---- A: the bolt of plate 5 with a stopper --------------------------------------------------------------------
class Stopped(Thumb):
    def __init__(self, stand=TB["stands"][0], gap=0.0):
        super().__init__(stand)
        self.open_end = self.x1 + TB["travel"] + .1
        self.X1 = self.open_end + O["stopper"]

    def _tail(self):
        """Plan of the stopper's foot: wider inside, so it cannot be pushed outwards."""
        n, a, b = TB["neck"]/2 + TB["neckGap"], self.open_end, self.X1
        return [(a, -n - 1.3), (b, -n), (b + 3, -n), (b + 3, n), (b, n), (a, n + 1.3)]

    def cuts(self):
        return super().cuts() + [slab(self._tail(), -1, TF + .1)]

    def stopper(self, tight=0.0):
        a, b = self.open_end, self.X1
        n = TB["neck"]/2 + TB["neckGap"]
        foot = [(a, -n - 1.3 - tight), (b, -n - tight), (b, n + tight), (a, n + 1.3 + tight)]
        s = slab(foot, 0, TF + .1).fuse(box(a, b, -5, 5, TF, TB["noseTop"]))
        return s.clean()

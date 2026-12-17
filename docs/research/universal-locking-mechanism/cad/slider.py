"""The captive thumb bolt, version 2 (plate 7): the thumb bolt's action, in a slot that is closed at both ends, so it cannot be pulled out of the cutter.

Frame as in parts.py: z = 0 is the pressing face, the hand at z < 0, the blade at +z.
Two parts. The slider (nose, block, two spring arms) is laid into a closed pocket from the blade side, nose first through the window.
The button, with a thick post, goes through the slot from the hand's side; its tenon is glued into the slider. After that the post meets solid
plastic at both ends of its travel. The arms only make the click, they hold nothing in place.
Version 1 (plate 6) clicked into four narrow grooves. Here each arm has a bigger bump with rounded edges that rides over one low hill between two wide hollows. The hollows
run on past both ends of the travel, so the post alone sets where the bolt stops and the click needs no exact place.
Print: cutter as always; slider flat, blade side on the bed, so nose and arms bend along the layers; button with its grip face on the bed.
All heights are whole layers of 0.16 on a first layer of 0.2. The faces of bumps and hill are to be printed in layers of 0.08, for a smooth slope.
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
SLOPE = np.radians(B["bumpDeg"])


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
        near, t = self.back + B["rimWall"], B["tongue"]/2        # only the middle reaches out, under the open button
        pts = np.array([(self.X0, -e), (near - c, -e), (near, -e + c), (self.X1, -t + c), (self.X1, t - c), (near, e - c), (near - c, e), (self.X0, e), *wall_pts])
        return slab(pts[ConvexHull(pts).vertices], 0, B["earThickness"])

    def _hollows(self):
        """Pocket floor under the bumps: one hill between two hollows, with slopes as steep as the bump."""
        d, e, y = F - B["hollowFloor"], B["hollowEnd"], (B["half"] - B["bumpLength"] - .5, B["half"] + B["sideGap"])
        a, b, hill, run = self.mid - e, self.mid + TRAVEL + e, B["hillFrom"], d/np.tan(SLOPE)
        for pts in ([(a, F + .001), (a, F - d), (self.mid + hill - run, F - d), (self.mid + hill, F + .001)],
                    [(b, F + .001), (b, F - d), (self.mid + TRAVEL - hill + run, F - d), (self.mid + TRAVEL - hill, F + .001)]):
            yield prism("XZ", pts, *y)
            yield prism("XZ", pts, -y[1], -y[0])

    def _bumps(self, top):
        """A flat tip with rounded edges on straight flanks, as wide at the foot as the tip of the arm."""
        r, low, y1, w = B["bumpRadius"], LOW - B["bump"], B["half"] - .1, B["armTip"]/2
        tip = [(0, low)] + [(B["bumpFlat"]/2 + r*np.sin(t), low + r - r*np.cos(t)) for t in np.linspace(0, SLOPE, 9)]
        x, z = tip[-1]
        foot = min(w, x + (top - z)/np.tan(SLOPE))
        half = tip + [(foot, z + (foot - x)*np.tan(SLOPE)), (foot, top + 1e-4)]
        pts = [(self.mid - x, z) for x, z in half[:0:-1]] + [(self.mid + x, z) for x, z in half]
        return [prism("XZ", pts, *q) for q in ((y1 - B["bumpLength"], y1), (-y1, B["bumpLength"] - y1))]

    def cuts(self):
        w, n, k = B["half"] + B["sideGap"], B["post"]/2 + B["neckGap"], B["nose"]/2 + B["windowGap"]
        out = [box(self.X0, self.back, -w, w, F, 6), box(self.slot0, self.slot1, -n, n, -1, F + .1), box(-.2, self.X0 + .2, -k, k, F, B["roof"])]
        return out + list(self._hollows())

    def slide(self, ridge=True, extra=0.0, marks=0):
        """`extra`: thicker arms, in whole layers. `marks`: dimples on the blade side that tell the kinds apart. `ridge`: with the bumps."""
        x0, x1, h, s, z1, t = self.x0, self.x1, B["half"], B["shoulder"]/2, LOW + B["block"], B["thick"] + extra
        w = B["armTip"]/2            # the arms narrow towards the tip, so that they bend along their whole length and not only at the root
        wings = slab([(x0, -s), (self.mid - w, -h), (self.mid + w, -h), (x1, -s), (x1, s), (self.mid + w, h), (self.mid - w, h), (x0, s)], z1 - t, z1)
        # the arm grows out of the block with a 45 degree corner, where it bends most
        r = min(B["rootFillet"], z1 - t - LOW)
        root = prism("YZ", [(-s - r, z1 - t + .01), (-s, z1 - t - r), (s, z1 - t - r), (s + r, z1 - t + .01)], x0, x1)
        a, k, b = GAP - B["reach"], B["nose"]/2, B["noseBevel"]
        nose = prism("XZ", [(x0 + .1, LOW), (a + b, LOW), (a, LOW + b), (a, z1 - b), (a + b, z1), (x0 + .1, z1)], -k, k)
        nose = nose.intersect(slab([(x0 + .1, -k), (a + b, -k), (a, -k + b), (a, k - b), (a + b, k), (x0 + .1, k)], 0, 9))
        ridges = self._bumps(z1 - t + .01) if ridge else []
        g = B["glue"]
        hole = box(self.p0 + B["tenonFrom"] - g, self.p0 + B["tenonFrom"] + B["tenonDepth"] + g, -B["tenon"]/2 - g, B["tenon"]/2 + g, 0, 9)
        s_ = wings.fuse(root, box(x0, x1, -s, s, LOW, z1), nose, *ridges).cut(hole)
        for y in (-.9, .9)[:marks]:
            s_ = s_.cut(cq.Solid.makeCylinder(.55, .5, V(1.5, y, z1 - .4)))
        return s_.clean()

    def button(self, height=B["buttonHeight"], grooves=3):
        """A skirt that hides the slot, open and shut, and a grip on it. The flanks lean about 45 degrees, so it prints grip down without support."""
        u, g, i, o = TOP - height, B["button"]/2, B["buttonInner"], B["buttonInner"] + B["buttonDepth"]
        f, e = B["buttonFlare"], B["buttonEdge"]
        side = [(i, TOP), (i, TOP - B["buttonSkirt"]), (i + f, u), (o - f, u), (o, TOP - B["buttonSkirt"]), (o, TOP)]
        plan = cq.Workplane("XY", origin=((i + o)/2, 0, u)).rect(o - i, 2*g).extrude(height).edges("|Z").fillet(B["buttonRound"]).val()
        b = prism("XZ", side, -g, g).intersect(plan).intersect(prism("YZ", [(-g, TOP), (-g, u + e), (-g + e, u), (g - e, u), (g, u + e), (g, TOP)], i, o))
        for j in range(grooves):
            q = (i + o)/2 + 1.5*(j - (grooves - 1)/2)
            b = b.cut(prism("XZ", [(q - .35, u - .01), (q, u + .35), (q + .35, u - .01)], -g - 1, g + 1))
        post = box(self.p0, self.p1, -B["post"]/2, B["post"]/2, TOP - .1, LOW)
        tenon = box(self.p0 + B["tenonFrom"], self.p0 + B["tenonFrom"] + B["tenonDepth"], -B["tenon"]/2, B["tenon"]/2, LOW - .1, LOW + B["block"] - .04)
        return b.fuse(post, tenon).clean()

    def bolt(self, pull=0.0, ridge=True):
        """Both parts together, as glued."""
        return self.slide(ridge).fuse(self.button()).translate(V(pull, 0, 0))


def spring(extra=0.0):
    """One arm bent by its bump, as a beam that narrows towards the tip; friction 0.35. `click_N`: push at the button to leave either end, `glide_N`: on top of
    the hill. Both count the friction of the bump and of the button, which the arms press against the rim. `stop_N`: pull at the button that should break the post."""
    t, ln, mu = B["thick"] + extra, B["half"] - .1 - B["bumpLength"]/2 - B["shoulder"]/2, .35
    d, r = B["bump"] - (B["stem"] - F), B["bumpRadius"]
    q, n = B["armTip"]/B["depth"], 2000
    flex = 3*sum(u*u/(q + (1 - q)*u) for u in ((k + .5)/n for k in range(n)))/n        # 1 for an arm of even width
    f = 2*3*2000*(B["depth"]*t**3/12)/ln**3/flex          # both arms, per mm of bend

    def push(up):          # the bump has climbed `up` of the way; its side gives the slope there
        c = max(1 - (d - up)/r, np.cos(SLOPE))
        s = (1 - c*c)**.5/c
        return f*up*((s + mu)/(1 - mu*s) + mu)
    w = B["post"]*B["postDepth"]**2/6
    return dict(arm_mm=round(t, 2), bend_mm=round(d, 2), strain_pct=round(150*t*d/ln**2/flex, 2), click_N=round(float(max(push(d*k/100) for k in range(101))), 1), glide_N=round(f*d*2*mu, 1),
                stop_N=round(21*w/(F/2 - TOP + B["buttonHeight"]/2)))

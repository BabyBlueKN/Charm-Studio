"""The captive thumb bolt, version 3 (plate 8): the click works sideways and the button snaps in, without glue.

Frame as in parts.py: z = 0 is the pressing face, the hand at z < 0, the blade at +z.
Slider: nose, two long L-shaped legs with a round bump at the end, and two tines that close behind the button's neck. Every side is an upright wall, so the
click's shape is drawn by the nozzle, not built from layers, and does not depend on how high the button sits.
Pocket: on each side one hill between two hollows. Hill and an inner rail stand 0.1 beside the legs and keep the bolt from twisting. At both ends the bump still leans on the hill's round corner and pulls the bolt against its stop.
Button: post in the slot, as before; above it a neck and a head that spreads the tines once and locks over them.
Print: slider with its lower face on the bed, button with its grip on the bed.
"""
import cadquery as cq
import numpy as np

from parts import GAP, HOME, P, V, box, slab
from slider import Slider
from thumb import prism

B = {**P["thumb"], **P["slider"], **P["snap"]}
TAG, TRAVEL, REST, F = "-snap", B["travel"], HOME, B["floor"]
LOW = F + (B["stem"] - F)/2
TOP = LOW - B["stem"]


class Snap:
    def __init__(self, stand=B["stands"][0], gap=0.0):
        self.X0 = stand
        self.x0, self.x1 = stand + .15, stand + .15 + B["depth"]
        self.p0, self.p1 = self.x0 + .05, self.x0 + .05 + B["postDepth"]
        self.slot0, self.slot1 = self.p0 - B["stop"], self.p1 + TRAVEL + B["stop"]
        self.back = self.x1 + TRAVEL + .25
        self.X1 = self.back + B["outerWall"]
        self.bump = self.x1 - .1 - B["bumpRadius"]
        self.mid = (self.x0 + self.x1)/2

    def body(self, wall_pts):
        from scipy.spatial import ConvexHull
        e, c = B["earWidth"]/2, B["corner"]
        pts = np.array([(self.X0, -e), (self.X1 - c, -e), (self.X1, -e + c), (self.X1, e - c), (self.X1 - c, e), (self.X0, e), *wall_pts])
        return slab(pts[ConvexHull(pts).vertices], 0, B["earThickness"])

    def cuts(self):
        w, n, k, c = B["hollow"], B["post"]/2 + B["neckGap"], B["nose"]/2 + B["windowGap"], .6
        pocket = slab([(self.X0, -w), (self.back - c, -w), (self.back, -w + c), (self.back, w - c), (self.back - c, w), (self.X0, w)], F, 6)
        r, h0, h1 = B["hillRadius"], self.bump + B["hillFrom"], self.bump + TRAVEL - B["hillFrom"]
        for s in (-1, 1):
            hill = box(h0 - r, h1 + r, *sorted((s*B["hill"], s*(w + .5))), F - .1, 7)
            hill = cq.Workplane(obj=hill).edges("|Z").edges(("<Y" if s > 0 else ">Y")).fillet(r).val()
            rail = box(self.X0 - 1, self.bump - B["bumpRadius"] - .35, *sorted((s*B["hill"], s*(w + .5))), F - .1, 7)
            pocket = pocket.cut(hill, rail)
        return [pocket, box(self.slot0, self.slot1, -n, n, -1, F + .1), box(-.2, self.X0 + .2, -k, k, F, B["roof"])]

    def slide(self, ridge=True, extra=0.0, marks=0):
        """`extra`: thicker legs. `marks`: dimples on the nose that tell the kinds apart. `ridge`: with the bumps."""
        x0, t, o, T, H = self.x0, B["leg"] + extra, B["legOut"], LOW + B["block"], LOW + B["legHeight"]
        a, k, b = GAP - B["reach"], B["nose"]/2, B["noseBevel"]
        n1, e = self.p1 - .05 + .05, B["tineEnd"]          # tines close behind the neck
        nose = prism("XZ", [(e, LOW), (a + b, LOW), (a, LOW + b), (a, T - b), (a + b, T), (e, T)], -k, k)
        nose = nose.intersect(slab([(e, -k), (a + b, -k), (a, -k + b), (a, k - b), (a + b, k), (e, k)], 0, 9))
        i = k - B["tine"]
        s = nose.cut(box(self.p0, n1, -i, i, 0, 9), box(n1 - .1, e + 1, -B["hook"], B["hook"], 0, 9))          # room for the neck
        for q in (-1, 1):          # slits into the nose: the tines bend along a long way
            s = s.cut(box(B["slitFrom"], self.p0 + .1, *sorted((q*i, q*(i - B["slit"]))), 0, 9))
            f, c = B["rootFillet"], 1.0
            leg = [(x0, k - .3), (x0, o - c), (x0 + c, o), (self.x1 - .1, o), (self.x1 - .1, o - t), (x0 + t + f, o - t), (x0 + t, o - t - f), (x0 + t, k + .5), (x0 + t + .5, k), (x0 + t + .5, k - .3)]
            s = s.fuse(slab([(x, q*y) for x, y in leg], LOW, H))
            if ridge:
                s = s.fuse(cq.Solid.makeCylinder(B["bumpRadius"], H - LOW, V(self.bump, q*o, LOW)).intersect(box(0, 20, *sorted((q*(o - t + .05), q*20)), 0, 9)))
        for y in (-.9, .9)[:marks]:
            s = s.cut(cq.Solid.makeCylinder(.45, .5, V(-1.3, y*.9, T - .4)))
        return s.clean()

    def button(self, easy=False):
        """`easy`: 0.08 more room up and down, both under the button and at the head; marked by two grip grooves instead of three."""
        g = .08 if easy else 0.
        stem, neck = B["stem"] + g, B["neckHeight"] + g
        top = LOW - stem
        s = Slider()
        b = s.button(grooves=2 if easy else 3).intersect(box(-20, 30, -20, 20, -20, -.139)).translate(V(0, 0, top + .14))          # the cap alone; version 2 ends at -0.14
        n, h, u = B["nose"]/2 - B["tine"] - B["fit"], B["nose"]/2 - B["tine"] + B["catch"], LOW + neck
        q0, q1 = self.p0 + B["fit"], self.p1 - B["fit"]
        post = box(self.p0, self.p1, -B["post"]/2, B["post"]/2, top - .1, LOW)
        stalk = box(q0, q1, -n, n, LOW - .1, u + .3)
        head = prism("YZ", [(-h, u), (-h, u + .24), (-n + .35, u + .88), (n - .35, u + .88), (h, u + .24), (h, u)], self.p1 - B["fit"] - B["headLength"], q1)
        return b.fuse(post, stalk, head).clean()

    def bolt(self, pull=0.0, ridge=True):
        return self.slide(ridge).fuse(self.button()).translate(V(pull, 0, 0))


def spring(extra=0.0):
    """One leg as an L-shaped beam: the part across turns, the part along bends. Rounds of bump and hill give the slope; friction 0.35."""
    t, mu, E = B["leg"] + extra, .35, 2000
    x0, r, R = 2.75, B["bumpRadius"], B["bumpRadius"] + B["hillRadius"]
    b = x0 + B["depth"] - .1 - r - x0 - t/2
    a = B["legOut"] - t/2 - B["nose"]/2
    m = b*b/3 + a*b
    k = 2*E*(B["legHeight"]*t**3/12)/(b*m)
    tip = B["legOut"] + r
    d = tip - B["hill"]          # bend on top of the hill
    cy = B["hill"] + B["hillRadius"] - B["legOut"]
    start = (R*R - B["hillFrom"]**2)**.5 - cy

    def push(u):
        c = min(1, (cy + u)/R)
        s = (1 - c*c)**.5/c
        return k*u*(s + mu)/(1 - mu*s) if mu*s < .95 else 0
    tine = 1.5*B["tine"]*B["catch"]/(B["slitFrom"] - (2.75 + .05 + B["postDepth"] - B["fit"] - B["headLength"]))**2
    return dict(leg_mm=round(t, 2), bend_mm=round(d, 2), bend_at_rest_mm=round(start, 2), strain_pct=round(50*t*d/m, 2), click_N=round(max(push(start + (d - start)*j/100) for j in range(101)), 1),
                glide_N=round(k*d*mu, 1), tine_strain_once_pct=round(100*tine, 2))

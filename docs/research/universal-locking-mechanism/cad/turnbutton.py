"""The turn button: one flat piece in the cutter's rim. Its neck has two flat sides, so it slides into a slot in the rim at one angle only, well
outside the angles it works in. A quarter turn moves its tab from along the rim into the stamp. Pushing the tab cannot turn it: the push goes through the pivot.

Local frame as in parts.py: x outwards from the stamp's edge, y along the rim, z = 0 the pressing face, the blade at +z. `turn`: 0 shut, 90 open.
"""
import math

import cadquery as cq
import numpy as np

from parts import GAP, P, V, WALL, box, slab

T = P["turn"]
C, W = T["pivotAt"], T["width"]/2
REACH = C - GAP + T["reach"]          # from the pivot to the tip


def cyl(r, z0, z1, x=C, y=0):
    return cq.Solid.makeCylinder(r, z1 - z0, V(x, y, z0))


def flat(pts, w=W):
    """Profile (u along the tab, z), as thick as the button is wide."""
    return cq.Workplane("XZ", origin=(0, w, 0)).polyline(pts).close().extrude(2*w).val()


def button(turn=0.0, dot=T["dot"]):
    """`dot`: height of the raised dot on the tab; 0 for none."""
    lo, hi, b, r, t = T["low"], T["high"], .5, REACH, T["tail"]
    tab = flat([(-t, lo), (r - b, lo), (r, lo + b), (r, hi - b), (r - b, hi), (-t, hi)])
    c = .5          # the tip narrows, to find the notch
    tab = tab.intersect(slab([(-9, -W), (r - c, -W), (r, -W + c), (r, W - c), (r - c, W), (-9, W)], 0, 9)).intersect(cyl(t, 0, 9, 0).fuse(box(0, 9, -9, 9, 0, 9)))
    n = T["neck"]/2
    body = flat([(-n, -.1), (n, -.1), (n, lo + .1), (-n, lo + .1)]).intersect(cyl(n, -1, 9, 0))
    k, u, e = T["knobHalf"], -T["play"]/2 - T["knobHeight"], .6
    knob = flat([(-k, -T["play"]/2), (-k, u + e), (-k + e, u), (k - e, u), (k, u + e), (k, -T["play"]/2)]).intersect(cyl(k, -9, 9, 0))
    s = tab.fuse(body, knob)
    if dot:
        s = s.fuse(cq.Solid.makeCone(.4 + dot, .4, dot, V(T["dotAt"], 0, lo), V(0, 0, -1)))
    s = s.clean().translate(V(C, 0, 0))
    return s.rotate(V(C, 0, 0), V(C, 0, 1), 180 - turn)


def ear_plan():
    """The rim a little wider round the pivot; the slot's two lips are part of it."""
    e = T["edge"]
    return [(WALL - .5, -8), (WALL + 4.9, -8), (e, -4.2), (e, 4.2), (WALL + 4.9, 9), (WALL - .5, 9)]


def cuts(roof=T["roof"]):
    """Pocket under the rim, window in the wall, slot with the hole."""
    r, g = REACH + T["windowGap"] + .1, T["windowGap"]
    z1 = T["high"] + .15
    # what tab and tail sweep, in the window's height
    ring = [(C - r*math.cos(q), r*math.sin(q)) for q in np.linspace(0, math.pi/2, 24)]
    sweep = slab([(C, -W - g), (C - r, -W - g), *ring, (C + W + g, r), (C + W + g, -W - g)], roof, z1)
    round_ = cyl(T["tail"] + .25, roof, z1).fuse(cyl(T["tail"] + .25, roof, 30).intersect(box(WALL + .05, 99, -99, 99, 0, 30)))
    pocket = slab([(WALL, -6.2), (40, -6.2), (40, REACH + 1), (WALL, REACH + 1)], roof, 30)
    q, w = math.radians(T["slotDeg"]), W + T["slotGap"]
    c, s = math.cos(q), math.sin(q)
    at = lambda u, v: (C + u*c - v*s, u*s + v*c)
    slot = slab([at(0, -w), at(T["hole"] + .6, -w), at(12, -w - .5), at(12, w + .5), at(T["hole"] + .6, w), at(0, w)], -1, roof + .1)
    return [sweep, round_, pocket, slot, cyl(T["hole"], -1, roof + .1)]


def dimples(roof=T["roof"]):
    """Hollows for the dot under the rim: one for open, one for shut."""
    h, r = T["hollow"], T["dotAt"]
    return [cq.Solid.makeCone(.46 + h, .46, h, V(C + r*math.cos(a), r*math.sin(a), roof + .001), V(0, 0, -1)) for a in (math.pi, math.pi/2)]


def notch(home=0.2):
    """In the stamp: what the tab sweeps, a little wider. z from the stamp's back."""
    r, g = REACH + T["notchGap"], T["notchGap"]
    arc = [(C - r*math.cos(q), r*math.sin(q)) for q in np.linspace(0, 1.2, 24)]
    return slab([(1, -W - g), (C - r, -W - g), *arc, (1, arc[-1][1])], T["notchLow"] - home, T["notchHigh"] - home)

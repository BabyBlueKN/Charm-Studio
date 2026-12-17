"""The turn button: one flat piece in the cutter's rim. Its neck has two flat sides, so it slides into a slot in the rim at one angle only: 45 degrees
past shut, with the tab through the window. A stamp in the cutter blocks that angle, and past open there is a solid stop. A quarter turn moves the tab from along the
rim into the stamp. Pushing the tab cannot turn it: the push goes through the pivot.

Local frame as in parts.py: x outwards from the stamp's edge, y along the rim, z = 0 the pressing face, the blade at +z. `turn`: 0 shut, 90 open, -45 the way in.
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
    return [(WALL - .5, -8), (WALL + 4.9, -8), (e, -4.2), (e, 2), (e + .3, 4), (e + .3, 7.2), (WALL + 4.9, 9.8), (WALL - .5, 9.8)]


def cuts(roof=T["roof"]):
    """Pocket under the rim, window in the wall, slot with the hole."""
    r, g = REACH + T["windowGap"] + .1, T["windowGap"]
    z1, w = T["high"] + .15, W + g
    way = math.pi + math.radians(T["slotDeg"])          # direction of the tab on the way in
    ray = lambda a, u, v: (C + u*math.cos(a) - v*math.sin(a), u*math.sin(a) + v*math.cos(a))
    arc = [ray(a, r, 0) for a in np.linspace(math.pi/2, way, 40)]
    sweep = slab([(C, 0), ray(math.pi/2, 0, -w), ray(math.pi/2, r, -w), *arc, ray(way, r, w), ray(way, 0, w)], roof, z1)
    # the window's top slopes 45 degrees from both ends, so that only a short piece of it is a bridge
    y0, y1, h = -T["pivotAt"] - 1.9, r, 3.2
    gable = cq.Workplane("YZ", origin=(-6, 0, 0)).polyline([(y0, z1 - .01), (y0 + h, z1 + h), (y1 - h, z1 + h), (y1, z1 - .01)]).close().extrude(10).val()
    wall = slab([ray(a, u, v) for a, u, v in ((way, r, w), (way, 0, w), (math.pi/2, 0, -w), (math.pi/2, r, -w))] + [(-5, r), (-5, y0 - 1)], 0, 20)
    tail = cyl(T["tail"] + .25, roof, z1).fuse(cyl(T["tail"] + .25, roof, 30).intersect(box(WALL + .05, 99, -99, 99, 0, 30)), box(C + 2, 40, -1.5, 3, roof, 30))          # the box: no sliver at the slot's lip
    # under the rim: room for the tab along the rim, and a straight way in. What is left beside them is the stop behind "open"
    along = slab([(WALL, -6.4), (C + W + .25, -6.4), (C + W + .25, REACH + 1), (WALL, REACH + 1)], roof, 30)
    q = math.radians(T["slotDeg"])
    at = lambda u, v: (C + u*math.cos(q) - v*math.sin(q), u*math.sin(q) + v*math.cos(q))
    strip = slab([at(0, -w), at(14, -w), at(14, w), at(0, w)], roof, 30)
    w = W + T["slotGap"]
    slot = slab([at(0, -w), at(T["hole"] + .6, -w), at(14, -w - .5), at(14, w + .5), at(T["hole"] + .6, w), at(0, w)], -1, roof + .1)
    return [sweep, gable.intersect(wall), tail, along, strip, slot, cyl(T["hole"], -1, roof + .1)]


def dimples(roof=T["roof"]):
    """Hollows for the dot under the rim: open, shut, and the way in."""
    h, r = T["hollow"], T["dotAt"]
    return [cq.Solid.makeCone(.46 + h, .46, h, V(C + r*math.cos(a), r*math.sin(a), roof + .001), V(0, 0, -1)) for a in (math.pi, math.pi/2, math.pi + math.radians(T["slotDeg"]))]


def notch(home=0.2):
    """In the stamp: what the tab sweeps, a little wider. z from the stamp's back."""
    r, g = REACH + T["notchGap"], T["notchGap"]
    arc = [(C - r*math.cos(q), r*math.sin(q)) for q in np.linspace(0, 1.2, 24)]
    return slab([(1, -W - g), (C - r, -W - g), *arc, (1, arc[-1][1])], T["notchLow"] - home, T["notchHigh"] - home)

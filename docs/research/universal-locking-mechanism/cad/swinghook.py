"""Backup 1, the swing hook: one solid piece under the rim that turns a quarter round a foot. No spring, no catch. From the hand's side nothing shows.

It slides in along a slot in the rim's underside at one angle only, 45 degrees past shut, where a stamp blocks it. Past open there is a solid stop.
Frame as in parts.py: x outwards, y along the rim, z = 0 the pressing face, the blade at +z. `turn`: 0 shut, 90 open, -45 the way in.
"""
import math

import cadquery as cq
import numpy as np

from parts import GAP, P, V, WALL, box, slab

T = P["swing"]
C, W, G = T["pivotAt"], T["width"]/2, T["gap"]
R = C - GAP + T["reach"]          # pivot to tip


def cyl(r, z0, z1, x=C, y=0):
    return cq.Solid.makeCylinder(r, z1 - z0, V(x, y, z0))


def cone(r0, r1, z0, z1, x=C):
    return cq.Solid.makeCone(r0, r1, z1 - z0, V(x, 0, z0))


def hook(turn=0.0, dot=T["dot"]):
    """The tab points to +u, the finger's stub to -u. All of it lies between two flat sides, on one of which it is printed."""
    lo, hi, f, n, c0, b = T["low"], T["high"], T["foot"], T["neck"], T["coneFrom"], .45
    side = lambda pts: cq.Workplane("XZ", origin=(0, W, 0)).polyline(pts).close().extrude(2*W).val()
    tab = side([(0, lo), (R - b, lo), (R, lo + b), (R, hi - b), (R - b, hi), (0, hi)])
    tab = tab.intersect(slab([(0, -W), (R - .5, -W), (R, -W + .5), (R, W - .5), (R - .5, W), (0, W)], 0, 9))
    e = T["ledge"]          # the long edge that slips under the ledge when open
    tab = tab.cut(cq.Workplane("YZ", origin=(n + .4, 0, 0)).polyline([(-W - .01, hi - e), (-W - .01, hi + .01), (-W + e, hi + .01)]).close().extrude(20).val())
    foot = cyl(f, lo, c0, 0).fuse(cone(f, n, c0, c0 + f - n, 0), cyl(n, lo, T["knobFrom"] + .1, 0))
    k, z0, z1 = T["knobReach"], T["knobFrom"], T["knobTo"]
    knob = side([(-k, z0), (n, z0), (n, z1 - .5), (n - .5, z1), (-k + .5, z1), (-k, z1 - .5)]).intersect(cyl(k, 0, 9, 0))
    s = foot.fuse(knob).intersect(box(-9, 9, -W, W, 0, 9)).fuse(tab)
    if dot:
        s = s.fuse(cone(.4 + dot, .4, 0, dot, T["dotAt"]).rotate(V(T["dotAt"], 0, 0), V(T["dotAt"] + 1, 0, 0), 180).translate(V(0, 0, lo)))
    return s.clean().translate(V(C, 0, 0)).rotate(V(C, 0, 0), V(C, 0, 1), 180 - turn)


def house_plan():
    e = T["edge"]
    return [(WALL - .6, -4.6), (e - 1.2, -4.6), (e, -3.4), (e, 7.2), (e - 1.2, 8.4), (WALL - .6, 8.4)]


def body():
    return slab(house_plan(), 0, T["house"])


def cuts():
    r, f, n, c0, top = T["roof"], T["foot"] + G, T["neck"] + G, T["coneFrom"], T["house"] + 4
    ray = lambda a, u, v: (C + u*math.cos(a) - v*math.sin(a), u*math.sin(a) + v*math.cos(a))
    way, up, w, q = math.radians(180 + T["slotDeg"]), math.pi/2, W + G, math.radians(T["slotDeg"])
    far = R + T["windowGap"]
    hole = cyl(f, r, c0 + .05).fuse(cone(f, n, c0 + .05, c0 + .05 + f - n), cyl(n, r, top))
    # all the places of the tab, from open to the way in; on the rim's side open towards the blade
    arc = [ray(a, far, 0) for a in np.linspace(up, way, 40)]
    sector = [(C, 0), ray(up, 0, -w), ray(up, far, -w), *arc, ray(way, far, w), ray(way, 0, w)]
    z1 = T["high"] + .15
    low = slab(sector, r, z1)
    high = slab(sector, r, top).intersect(box(WALL, 99, -99, 99, 0, 99))
    # window: its top slopes from both ends, so that only a short piece of it is a bridge
    y0, y1, h = -C - 1.9, far, 3.2
    gable = cq.Workplane("YZ", origin=(-6, 0, 0)).polyline([(y0, z1 - .01), (y0 + h, z1 + h), (y1 - h, z1 + h), (y1, z1 - .01)]).close().extrude(6 + WALL + .01).val()
    slot = slab([ray(q, 0, -w), ray(q, 14, -w), ray(q, 14, w), ray(q, 0, w)], r, top)
    # the ledge: the outer side of the open tab's place leans inwards above it
    e, x = T["ledge"], C + W + G
    ledge = cq.Workplane("XZ", origin=(0, far, 0)).polyline([(x + .01, T["high"] - e + .08), (x - e, T["high"] + .08), (x - e, top), (x + .01, top)]).close().extrude(far - 4.9).val()
    return [hole, low, high.cut(ledge), gable, slot]


def dimples():
    h, d = T["hollow"], T["dotAt"]
    return [cone(.46, .46 + h, T["roof"] - h, T["roof"] + .001, C).translate(V(d*math.cos(a), d*math.sin(a), 0)) for a in (math.pi, math.pi/2)]


def notch(home=0.2):
    r, g = R + T["notchGap"], T["notchGap"]
    arc = [(C - r*math.cos(q), r*math.sin(q)) for q in np.linspace(0, 1.2, 24)]
    return slab([(1, -W - g), (C - r, -W - g), *arc, (1, arc[-1][1])], T["low"] - .15 - home, T["high"] + .2 - home)

"""Plate 26: plate 24's slide (cart5.py) with a wide cap on the button, the owner's idea of 18 December 2026: the cover is sandwiched between the cap
above and the button's flanges below, so the thumb gets a grip about 9 wide without a wider housing.

The button is plate 24's, with its grip cut down to a shoulder just above the cover and a narrow post (1.4 wide, the button's full length) rising
from it. The cap is a plate with a slot for the post; two tongues beside the slot, cut free by slits, bend sideways in the cap's plane as the cap is
pressed on, and snap under a barb on each side of the post. The cap rests on the shoulder when pressed, 0.1 above it, 0.2 above the cover.

Printing: the cap flat on its underside (its tongues bend in the layers); the button upside down on its post's top (every overhang 45 degrees or a
0.4 shoulder), with a brim; cover, bolt and rim as plate 24's.
"""
import cadquery as cq
import numpy as np

import cart5 as k5
from cart5 import BACK, FRONT, GR0, GR1, ZT, Y_OPEN, Y_SHUT, EDGE, CX0, STROKE, bolt, cover, drawn_back          # noqa: F401  (used by the checks)
from parts import P, V, box, slab

K = P["cap6"]
XG = (GR0 + GR1)/2          # the post's middle, across
SH = ZT + K["shoulder"]          # the grip's top: a shoulder 0.1 above the cover
Z0 = ZT + K["capGap"]          # the cap's underside
Z1 = Z0 + K["capThick"]          # its top
PT = K["postTop"]
HP = K["post"]/2          # the post's half width
HH = HP + K["holeGap"]          # the slot's half width
TW = K["tongue"]
TONGUE_TOP = PT - K["barbHigh"] - K["barbGap"]          # the tongues' top under the barbs (a pocket in the cap there)
X0, X1 = CX0 + K["capInset"], EDGE - K["capEdge"]
HL = K["capLong"]/2
SLOT_Y = FRONT + K["holeGap"]          # the slot runs the post's full length
TIP_Y = SLOT_Y - .1          # the tongues end a little short of the slot's ends, clear of its corners


def button(s=Y_SHUT):
    """Plate 24's button, its grip cut to a shoulder 0.1 above the cover, with the post and its two barbs."""
    b = k5.button(0).cut(box(-9, 30, -40, 40, SH, 30))
    b = b.fuse(box(GR0, GR1, BACK, FRONT, SH - .3, SH))          # the shoulder's top, flat (the old grip had notches cut across it)
    b = b.fuse(box(XG - HP, XG + HP, BACK, FRONT, SH - .01, PT))
    for side in (1, -1):
        y0, y1 = (K["barbFrom"], K["barbTo"]) if side > 0 else (-K["barbTo"], -K["barbFrom"])
        x = XG + side*HP
        lo = PT - K["barbHigh"]
        prof = [(x - side*.01, lo), (x + side*K["barb"], lo), (x - side*.01, PT)]
        b = b.fuse(cq.Workplane("XZ", origin=(0, y1, 0)).polyline(prof).close().extrude(y1 - y0).val())          # flat underside, ramp on top
    return b.clean().translate(V(0, s, 0))


def _shape(u):
    return u*u*(3 - u)/2


def tongue(side, flex=0.0):
    """A tongue beside the slot, held at its root and free at the end towards its barb; flex bends it away from the post."""
    r, f = (K["tongueRoot"], TIP_Y) if side > 0 else (-K["tongueRoot"], -TIP_Y)
    ys = np.linspace(r, f, 13)
    inner = [XG + side*(HH + flex*_shape(abs(y - r)/abs(f - r))) for y in ys]
    pts = [(x, y) for x, y in zip(inner, ys)] + [(x + side*TW, y) for x, y in zip(inner[::-1], ys[::-1])]
    root = [(XG + side*HH, r - side*.6), (XG + side*(HH + TW), r - side*.6)]          # overlap into the cap's body at the root
    t = slab(pts, Z0, Z1).fuse(box(min(root[0][0], root[1][0]), max(root[0][0], root[1][0]), min(r, r - side*.6), max(r, r - side*.6), Z0, Z1))
    return t.cut(_pocket(side))


def cap(s=Y_SHUT, flex=0.0):
    c = cq.Workplane("XY").box(X1 - X0, 2*HL, K["capThick"], centered=False).edges("|Z").fillet(1.2).edges(">Z").fillet(.4).val().translate(V(X0, -HL, Z0))
    for d in (-3.3, 0, 3.3):          # low ribs across the slide, for the thumb, clear of the slot and tongues
        for x0, x1 in ((X0 + .8, XG - HH - TW - K["slit"] - .3), (XG + HH + TW + K["slit"] + .3, X1 - .8)):
            if x1 - x0 > .5:
                c = c.fuse(box(x0, x1, d - K["rib"]/2, d + K["rib"]/2, Z1 - .05, Z1 + K["ribHigh"]))
    w = HH + TW + K["slit"]
    c = c.cut(box(XG - HH, XG + HH, -SLOT_Y, SLOT_Y, Z0 - 1, Z1 + 1))          # the slot
    for side in (1, -1):
        r, f = (K["tongueRoot"], SLOT_Y + K["endGap"]) if side > 0 else (-K["tongueRoot"], -SLOT_Y - K["endGap"])
        if flex:          # bent (for the checks only): cut the tongue's whole room and put the bent tongue in it
            c = c.cut(box(min(XG + side*HH, XG + side*w), max(XG + side*HH, XG + side*w), min(r, f), max(r, f), Z0 - 1, Z1 + 1)).fuse(tongue(side, flex))
        else:          # as printed: the slit behind the tongue, the gap at its free end and the pocket over its barb
            c = c.cut(box(min(XG + side*(HH + TW), XG + side*w), max(XG + side*(HH + TW), XG + side*w), min(r, f), max(r, f), Z0 - 1, Z1 + 1))
            g0, g1 = sorted((side*TIP_Y, f))
            c = c.cut(box(min(XG + side*HH, XG + side*w), max(XG + side*HH, XG + side*w), g0, g1, Z0 - 1, Z1 + 1))
            c = c.cut(_pocket(side))
    return c.clean().translate(V(0, s, 0))


def _pocket(side):
    y0, y1 = sorted((K["barbFrom"] - .15, K["barbTo"] + .15)) if side > 0 else sorted((-K["barbTo"] - .15, -K["barbFrom"] + .15))
    return box(XG + side*HH - .3 if side > 0 else XG - HH - TW - .01, XG + HH + TW + .01 if side > 0 else XG - HH + .3, y0, y1, TONGUE_TOP, Z1 + 1)


def tongue_strain_pct():
    L = TIP_Y - K["tongueRoot"]
    return 150*TW*K["flex"]/L**2


def barb_room():
    """How far each tongue must move at its barb, and how far the check bends it there."""
    L = TIP_Y - K["tongueRoot"]
    u = ((K["barbFrom"] + K["barbTo"])/2 - K["tongueRoot"])/L
    return dict(needed_mm=round(K["barb"] - K["holeGap"], 3), bent_at_the_barb_mm=round(K["flex"]*_shape(u), 3), bent_at_the_end_of_the_barb_nearest_the_root_mm=round(K["flex"]*_shape((K["barbFrom"] - K["tongueRoot"])/L), 3))

"""Plate 26: plate 24's slide (cart5.py) with a wide cap on the button, the owner's idea of 18 December 2026: the cover is sandwiched between the cap
above and the button's flanges below, so the thumb gets a grip about 9 wide without a wider housing.

The button is plate 24's, with its grip cut down to a shoulder just above the cover and a narrow post (1.4 wide, the button's full length) rising
from it. The cap is solid, with no openings in its top (the owner's choice): a shallow blind socket underneath fits over the post's top, 0.1 around it,
and the owner glues it there. The cap is 0.1 above the shoulder and 0.2 above the cover.

Printing: the cap flat on its underside (the socket opens onto the bed); the button upside down on its post's top (every overhang 45 degrees or a
0.4 step), with a brim; cover, bolt and rim as plate 24's.
"""
import cadquery as cq

import cart5 as k5
from cart5 import BACK, FRONT, GR0, GR1, ZT, Y_OPEN, Y_SHUT, EDGE, CX0, STROKE, bolt, cover, drawn_back          # noqa: F401  (used by the checks)
from parts import P, V, box

K = P["cap6"]
XG = (GR0 + GR1)/2          # the post's middle, across
SH = ZT + K["shoulder"]          # the grip's top: a shoulder 0.1 above the cover
Z0 = ZT + K["capGap"]          # the cap's underside
Z1 = Z0 + K["capThick"]          # its top
HP = K["post"]/2          # the post's half width
PT = Z0 + K["socket"] - K["glueGap"]          # the post's top, just short of the socket's ceiling
X0, X1 = CX0 + K["capInset"], EDGE - K["capEdge"]
HL = K["capLong"]/2


def button(s=Y_SHUT):
    """Plate 24's button, its grip cut to a shoulder 0.1 above the cover, with the post."""
    b = k5.button(0).cut(box(-9, 30, -40, 40, SH, 30))
    b = b.fuse(box(GR0, GR1, BACK, FRONT, SH - .3, SH))          # the shoulder's top, flat (the old grip had notches cut across it)
    b = b.fuse(box(XG - HP, XG + HP, BACK, FRONT, SH - .01, PT))
    return b.clean().translate(V(0, s, 0))


def cap(s=Y_SHUT):
    c = cq.Workplane("XY").box(X1 - X0, 2*HL, K["capThick"], centered=False).edges("|Z").fillet(1.2).edges(">Z").fillet(.4).val().translate(V(X0, -HL, Z0))
    for d in (-3.3, 0, 3.3):          # three low ribs across the slide, for the thumb
        c = c.fuse(box(X0 + .8, X1 - .8, d - K["rib"]/2, d + K["rib"]/2, Z1 - .05, Z1 + K["ribHigh"]))
    g = K["holeGap"]
    c = c.cut(box(XG - HP - g, XG + HP + g, BACK - g, FRONT + g, Z0 - 1, Z0 + K["socket"]))          # the blind socket underneath, for the glue
    return c.clean().translate(V(0, s, 0))

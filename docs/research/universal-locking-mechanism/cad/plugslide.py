"""Backup 2, the sideways slide with an end plug: the rails are open at one end, the button goes in without bending anything, and a plug closes the end. A bit of
1.75 mm filament through the plug into the rim holds it. The button's spring then only clicks; both ends of its way are solid.
"""
import cadquery as cq

import sideslide as k
from parts import P, V

Q = P["plug"]
Y0 = k.Y_SHUT + k.BARB_Y + k.K["endGap"]          # where the button stops
END = Y0 + Q["length"]
AT = (Y0 + END)/2


def body():
    return k.body(END)


def plug(hole=Q["pin"]):
    g = Q["gap"]
    o = k.K["barb"] + .12 - g
    s = k.prism(k.rail(-g), Y0, END).fuse(k.prism([*k.flank(o, 20), (k.LEAF_X - .3, 20)], Y0, END)).intersect(cq.Solid.makeBox(40, 40, k.ZT - k.ZB, V(-9, -9, k.ZB)))
    return s.cut(cq.Solid.makeCylinder(hole/2, 20, V(Q["pinX"], AT, 0))).clean()


def cuts():
    return k.cuts(END) + [cq.Solid.makeCylinder(Q["pin"]/2, 9, V(Q["pinX"], AT, k.K["roof"] + .1))]


def pin():
    return cq.Solid.makeCylinder(.875, k.ZT - k.K["roof"] - .2, V(Q["pinX"], AT, k.K["roof"] + .15))

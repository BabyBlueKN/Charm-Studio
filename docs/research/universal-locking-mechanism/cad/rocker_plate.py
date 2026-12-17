"""Test plate 11: three hidden rockers with clicks of three strengths, and lock A of plate 10, on one ring. For the discs of plates 5 to 8.
Writes coupons/coupon11-*, data/coupon11.json, figures/coupon11.png and figures/rocker.png.

    <CadQuery python with matplotlib> docs/research/universal-locking-mechanism/cad/rocker_plate.py
"""
import json
import math

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np

import options as o
import rocker as r
from figures import CUT, FIG, MOVE, STAMP, show
from module_coupon import save as save_
from parts import GAP, HERE, HOME, V, WALL, put, vol
from rocker_check import piece, turned
from thumb import B as TB, notch

K, R, TOP, GOLD, BLUE = r.K, 22.5, 8.0, "#d9b04e", "#6f8fc9"
LIP, BUMPS = WALL + K["rim"], {0: .4, 90: .5, 180: .6}
Z = (V(0, 0, 0), V(0, 0, 1))


def ring():
    cyl = lambda q, a, b: cq.Solid.makeCylinder(q, b - a, V(0, 0, a))
    cone = lambda r0, r1, a, b: cq.Solid.makeCone(r0, r1, b - a, V(0, 0, a))
    s = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + 2 - 1.5*(TOP - 4)/13, 4, TOP), cyl(R + LIP, 0, 2.5), cone(R + LIP, R + WALL, 2.5, 4))
    ks = {a: r.Rocker(R, b) for a, b in BUMPS.items()}
    st, site = o.Stopped(), dict(p=(0, -R), angle=270)
    wall = [((R + WALL)*math.cos(a) - R - .8, (R + WALL)*math.sin(a)) for a in np.linspace(-.35, .35, 41)]
    s = s.fuse(put(st.body(wall), site), *[k.ear().rotate(*Z, a) for a, k in ks.items()])
    s = s.cut(cyl(R + GAP, -1, TOP + 1))
    for c in st.cuts():
        s = s.cut(put(c, site))
    for i, (a, k) in enumerate(ks.items()):
        for c in k.cuts():
            s = s.cut(c.rotate(*Z, a))
        s = s.fuse(k.bumps().rotate(*Z, a))
        for j in range(i + 1):          # one to three dimples on the hand's side
            q = math.radians(a - 9 - 4*j)
            s = s.cut(cq.Solid.makeCylinder(.6, .5, V((R + 5.2)*math.cos(q), (R + 5.2)*math.sin(q), -.1)))
    disc = cyl(R, 0, 4)
    for a in (0, 90, 180, 270):
        disc = disc.cut(put(notch(), dict(p=(R*math.cos(math.radians(a)), R*math.sin(math.radians(a))), angle=a)))
    return s.clean(), disc.clean(), ks, st, site


def bed(s, k=None, axis=None, deg=0):
    if k:
        s = s.rotate(*Z, -math.degrees(k.phi))
    if axis:
        s = s.rotate(V(0, 0, 0), axis, deg)
    b = s.BoundingBox()
    return s.translate(V(-(b.xmin + b.xmax)/2, -(b.ymin + b.ymax)/2, -b.zmin))


if __name__ == "__main__":
    s, disc, ks, st, site = ring()
    home, save = disc.translate(V(0, 0, HOME)), lambda x, n: save_(x, f"coupon11-{n}")

    def inside(shut):
        out = []
        for a, k in ks.items():
            t = 0 if shut else k.turn
            out += [(turned(k.rocker(), k, t).rotate(*Z, a), MOVE), (k.pin(t).rotate(*Z, a), GOLD), (k.key(t).rotate(*Z, a), BLUE)]
        return out + [(put(st.bolt(0 if shut else TB["travel"], height=2.0, grooves=2), site), MOVE), (put(st.stopper(-.03), site), GOLD)]
    shut, away, k = inside(True), inside(False), ks[90]
    path = cq.Solid.makeCylinder(R + GAP, 40, V(0, 0, -12))
    pins = dict(normal=0, tight=.04)

    def pin(grow):
        old, K["pinY"], K["pinX"] = (K["pinY"], K["pinX"]), K["pinY"] + grow, K["pinX"] + grow
        p = k.pin()
        K["pinY"], K["pinX"] = old
        return p
    res = dict(note="Calculated from the CAD. Nothing printed.", ring=save(s, "ring"),
               in_ring_mm3=dict(shut=[round(vol(p, s), 3) for p, _ in shut], open=[round(vol(p, s), 3) for p, _ in away]),
               in_disc_when_shut_mm3=[round(vol(p, home), 3) for p, _ in shut], in_the_opening_when_open_mm3=[round(vol(p, path), 3) for p, _ in away],
               parts={"rocker": save(bed(k.rocker(), k), "rocker"), **{f"pin-{n}": save(bed(pin(g), k, V(0, 1, 0), 90), f"pin-{n}") for n, g in pins.items()},
                      "key": save(bed(k.key(), k, V(1, 0, 0), 90), "key")})
    print(json.dumps(res, indent=1))
    (HERE/"data/coupon11.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    at, hand, blade = (0, 0, 0), ((.5, -.9, -1.5), (0, 0, -1)), ((.5, -.9, 1.5), (0, 0, 1))
    fig = plt.figure(figsize=(17, 6))
    show(fig.add_subplot(131), [(s, CUT, at), *((p, c, at) for p, c in away)], hand, "Open, from the hand's side", zoom=1.2)
    show(fig.add_subplot(132), [(s, CUT, at), *((p, c, at) for p, c in shut), (home, STAMP, at)], hand, "Shut, with a stamp you already have", zoom=1.2)
    show(fig.add_subplot(133), [(s, CUT, at), *((p, c, at) for p, c in shut)], blade, "Shut, from the blade's side", zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .94, .01)
    fig.savefig(FIG/"coupon11.png", dpi=110)

    k = r.Rocker(37.5)
    c, body, below, up = piece(k, 12), k.rocker(), ((.9, .35, 1.1), (0, 0, 1)), ((1, .4, -1.2), (0, 0, -1))
    n = V(math.cos(k.phi)*7, math.sin(k.phi)*7, 0)
    fig = plt.figure(figsize=(17, 9))
    show(fig.add_subplot(221), [(c, CUT, at), (body, MOVE, (n.x, n.y, 8)), (k.pin(), GOLD, (0, 0, -9)), (k.key(), BLUE, (n.x, n.y, 16))], below, "The parts, from the blade's side", zoom=1.2)
    show(fig.add_subplot(222), [(c, CUT, at), (body, MOVE, at), (k.pin(), GOLD, at)], up, "Shut, from the hand's side", zoom=1.2)
    for i, (t, name) in enumerate(((k.turn, "Open: the nose is inside the wall"), (0, "Shut: the nose is in the stamp"))):
        show(fig.add_subplot(223 + i), [(c, CUT, at), (turned(body, k, t), MOVE, at), (k.pin(t), GOLD, at), (k.key(t), BLUE, at)], ((.02, 0, 1), (0, 1, 0)), name, zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .95, .01, .06)
    fig.savefig(FIG/"rocker.png", dpi=95)

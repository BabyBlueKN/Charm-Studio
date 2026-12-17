"""The bolt (runner-up) on three whole sets, places from data/set-*.json. Checks that an open lock leaves the bore free.
Also the bolt's own test plate. Writes data/bolts.json, data/coupon2.json, coupons/coupon2-*, figures/bolts-*.png and figures/coupon2.png.

    <CadQuery python with matplotlib and trimesh> docs/research/universal-locking-mechanism/cad/bolts.py [plate] [solid | thumb | under | both | slider | snap]
"""
import json
import math
import sys

import cadquery as cq
import matplotlib.pyplot as plt
import numpy as np
import trimesh

from figures import CUT, FIG, MOVE, STAMP, show
from parts import GAP, HERE, V, WALL, put, slab, vol

THUMB, HIDDEN, BOTH, SLIDER, SNAP = (w in sys.argv[1:] for w in ("thumb", "under", "both", "slider", "snap"))
if SNAP:
    from snap import B, REST as SLIDE_HOME, Snap as Bar, TAG, TRAVEL, spring
    from thumb import notch
    PLATE, SLIDER = "coupon8", True
elif SLIDER:
    from slider import B, REST as SLIDE_HOME, TAG, TRAVEL, Slider as Bar, spring
    from thumb import notch
    PLATE = "coupon7"
elif HIDDEN or BOTH:
    import thumb
    import under
    from thumb import REST as SLIDE_HOME, notch
    from under import B, TAG, TRAVEL, Under as Bar, spring
    PLATE = "coupon5"
elif THUMB:
    from thumb import B, REST as SLIDE_HOME, TAG, TRAVEL, Thumb as Bar, notch, spring
    PLATE = "coupon4"
else:
    from bar import B, Bar, SOLID, TAG, TRAVEL, spring
    from parts import SLIDE_HOME, notch_tool
    PLATE = "coupon3" if SOLID else "coupon2"
    notch = lambda: notch_tool(B["notchWidth"])

OUT = HERE/"coupons"
BOLT_LIP = WALL + B["lipExtension"]          # 5 mm rim, as the owner offered for this lock; 7 for the thumb bolt
PRESS = ((-.5, -.9, -1.3), (0, 0, -1))
UNDER = ((-.5, -.9, 1.1), (0, 0, 1))


def local(pts, s):
    a, (px, py) = math.radians(s["angle"]), s["p"]
    r = [((x - px)*math.cos(a) + (y - py)*math.sin(a), -(x - px)*math.sin(a) + (y - py)*math.cos(a)) for x, y in pts]
    return [(u - .8, v) for u, v in r if abs(v) <= B["earWidth"]/2 and abs(u) < 12]


def fit(cut, bore, wall, sites, gaps):
    """Adds an ear with its channel at every site."""
    mods = [s.get("make", Bar)(s["stand"], g) for s, g in zip(sites, gaps)]
    for m, s in zip(mods, sites):
        cut = cut.fuse(put(m.body(local(wall, s)), s))
    cut = cut.cut(bore)
    for m, s in zip(mods, sites):
        for c in m.cuts():
            cut = cut.cut(put(c, s))
    return mods, cut.clean()


def check(name, cut, bore, stamp, mods, sites):
    """`in_bore_open`: what cutter and open bolts leave inside the bore, over its whole height. Zero: nothing can touch a stamp."""
    shut, away = [put(m.bolt(0), s) for m, s in zip(mods, sites)], [put(m.bolt(TRAVEL), s) for m, s in zip(mods, sites)]
    home = stamp.translate(V(0, 0, SLIDE_HOME))
    r = dict(bolts=len(sites), stands=[s["stand"] for s in sites], cutter_valid_one_body=bool(cut.isValid() and len(cut.Solids()) == 1), stamp_valid_one_body=bool(stamp.isValid() and len(stamp.Solids()) == 1),
             in_bore_open_mm3=round(sum(vol(x, bore) for x in (cut, *away)), 4), in_bore_shut_mm3=round(sum(vol(x, bore) for x in shut), 2),
             shut_overlap=round(sum(vol(home, x) + vol(cut, x) for x in shut) + vol(home, cut), 4), open_overlap=round(sum(vol(cut, x) for x in away), 4),
             stamp_passing_overlap=round(max(vol(stamp.translate(V(0, 0, float(h))), x) for h in np.arange(-5, 17.01, .5) for x in (cut, *away)), 4))
    # every bolt on its way from shut to open: only its click ridge may touch the cutter
    r["travel_hits_except_ridge_mm3"] = round(max(vol(put(m.bolt(float(q), ridge=False), s), cut) for m, s in zip(mods, sites) for q in np.linspace(0, TRAVEL, 8)), 4)
    # a finger squeezing the rim: how far the open bolt lies behind the ear's outer edge
    r["open_bolt_behind_ear_edge_mm"] = round(min(m.X1 - m.bolt(TRAVEL).BoundingBox().xmax for m in mods), 2)
    print(name, r, flush=True)
    assert r["cutter_valid_one_body"] and r["stamp_valid_one_body"], name
    return shut, away, home, r


def sets():
    res = {}
    for name in ("circle75", "goat75", "circle40"):
        d = json.loads((HERE/f"data/set-{name}{TAG}.json").read_text())
        cut = slab(d["wall"], 0, 4).fuse(slab(d["boltLip"], 0, 2.5))
        for a, b in zip(d["taper"], d["taper"][1:]):
            cut = cut.fuse(slab(b["ring"], a["z"] - .01, b["z"]))
        bore = slab(d["bore"], -1, 20)
        stamp = slab(d["outline"], 0, 4)
        for s in d["bolts"]:
            stamp = stamp.cut(put(notch(), s))
        mods, cut = fit(cut, bore, d["wall"], d["bolts"], [0.]*9)
        shut, away, home, res[name] = check(name, cut, bore, stamp.clean(), mods, d["bolts"])
        res[name]["beyond_lip"] = [round(s["beyond"], 2) for s in d["bolts"]]
        fig = plt.figure(figsize=(15, 6))
        at = (0, 0, 0)
        show(fig.add_subplot(121), [(cut, CUT, at), *((x, MOVE, at) for x in away)], PRESS, f"{d['name']}, bolts open: nothing stands in the opening", zoom=1.25)
        show(fig.add_subplot(122), [(cut, CUT, at), *((x, MOVE, at) for x in shut), (home, STAMP, at)], PRESS, "Bolts pushed in: the stamp is held (handle not drawn)", zoom=1.25)
        fig.subplots_adjust(0, 0, 1, .95, .01)
        fig.savefig(FIG/f"bolts-{name}{TAG}.png", dpi=120)
        plt.close(fig)
    (HERE/f"data/bolts{TAG}.json").write_text(json.dumps(res, indent=2) + "\n", newline="\n")


def save(shape, name):
    cq.exporters.export(cq.Workplane(obj=shape), str(OUT/f"{name}.step"))
    cq.exporters.export(cq.Workplane(obj=shape), str(OUT/f"{name}.stl"), tolerance=.01, angularTolerance=.1)
    m = trimesh.load(OUT/f"{name}.stl")
    assert m.is_watertight and shape.isValid() and len(shape.Solids()) == 1 and abs(m.bounds[0][2]) < 1e-6, name
    return dict(volume_mm3=round(shape.Volume()), size_mm=[round(float(v), 2) for v in m.bounds[1] - m.bounds[0]], watertight=True)


def plate():
    """One short ring, four channels that differ only in their gap; a disc; bolts. 45 mm round, 8 mm high."""
    R, TOP = 22.5, 8.0
    cyl = lambda r, a, b: cq.Solid.makeCylinder(r, b - a, V(0, 0, a))
    cone = lambda r0, r1, a, b: cq.Solid.makeCone(r0, r1, b - a, V(0, 0, a))
    gaps = [0.]*4 if THUMB or SLIDER else [0., -.05, 0., .07]
    sites = [dict(p=(R*math.cos(a), R*math.sin(a)), angle=math.degrees(a), stand=B["stands"][0]) for a in (0, math.pi/2, math.pi, 3*math.pi/2)]
    bore = cyl(R + GAP, -1, TOP + 1)
    ring = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + 2 - 1.5*(TOP - 4)/13, 4, TOP), cyl(R + BOLT_LIP, 0, 2.5), cone(R + BOLT_LIP, R + WALL, 2.5, 4))
    wall = [((R + WALL)*math.cos(a), (R + WALL)*math.sin(a)) for a in np.linspace(0, 2*math.pi, 361)]
    disc = cyl(R, 0, 4)
    for s in sites:
        disc = disc.cut(put(notch(), s))
    mods, ring = fit(ring, bore, wall, sites, gaps)
    for i, n in enumerate(() if THUMB or SLIDER else (2, 1, 2, 3)):     # holes beside each channel: 1 tight, 2 normal, 3 loose
        for j in range(n):
            a = math.radians(90*i + 38 + 5*j)
            ring = ring.cut(cq.Solid.makeCylinder(.8, 6, V((R + WALL + 2.1)*math.cos(a), (R + WALL + 2.1)*math.sin(a), -1)))
    ring, disc = ring.clean(), disc.clean()
    if SLIDER:
        return captive(ring, bore, disc, mods, sites)
    shut, away, home, res = check("plate", ring, bore, disc, mods, sites)
    def stand(bolt):      # on its outer face
        bolt = bolt.rotate(V(0, 0, 0), V(0, 1, 0), 90)
        b = bolt.BoundingBox()
        return bolt.translate(V(-(b.xmin + b.xmax)/2, 0, -b.zmin))
    res.update(note="Calculated from the CAD. Nothing printed.", extra_room_mm=gaps, spring=dict(loose=spring(extra=-.1), nominal=spring(), tight=spring(extra=.1)), beyond_lip_mm=round(mods[0].X1 - BOLT_LIP, 2), ring=save(ring, f"{PLATE}-ring"), disc=save(disc, f"{PLATE}-disc"))
    # thumb bolt: the fits differ in the bolt, not in the ring; the number of grooves on the grip tells them apart
    kinds = dict(light=dict(click=-.1, grooves=1), normal={}, firm=dict(click=.1, grooves=3), low=dict(height=2.)) if THUMB else {"": {}}
    res["bolt"] = {k: save(stand(Bar().bolt(0, **v)), f"{PLATE}-bolt" + (k and f"-{k}")) for k, v in kinds.items()}
    res["bolt"] = res["bolt"] if THUMB else res["bolt"][""]

    (HERE/f"data/{PLATE}.json").write_text(json.dumps(res, indent=2) + "\n", newline="\n")
    fig, at = plt.figure(figsize=(16, 5.4)), (0, 0, 0)
    show(fig.add_subplot(131), [(ring, CUT, at), *((x, MOVE, at) for x in away)], PRESS, "Bolts open: the opening is clear", zoom=1.2)
    show(fig.add_subplot(132), [(ring, CUT, at), *((x, MOVE, at) for x in shut), (home, STAMP, at)], PRESS, "Bolts pushed in: the disc is held", zoom=1.2)
    show(fig.add_subplot(133), [(ring, CUT, at), *((x, MOVE, at) for x in shut)], UNDER, "From the blade side: bolts lie in open channels", zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .94, .01)
    fig.savefig(FIG/f"{PLATE}.png", dpi=120)


def captive(ring, bore, disc, mods, sites):
    """Plate 7: the captive thumb bolt, version 2. Arms of three thicknesses, told apart by dimples; one kind of button."""
    shut, away, home, res = check("plate", ring, bore, disc, mods, sites)
    m = mods[0]
    flat = lambda s: s.translate(V(-m.mid, 0, -s.BoundingBox().zmin))
    over = lambda s: flat(s.rotate(V(0, 0, 0), V(1, 0, 0), 180))
    kinds = dict(a=0., b=.15) if SNAP else dict(a=0., b=.16, c=.32)
    under = flat if SNAP else over          # version 3 lies on its other face
    res.update(note="Calculated from the CAD. Nothing printed.", spring={k: spring(v) for k, v in kinds.items()}, ring=save(ring, f"{PLATE}-ring"), disc=save(disc, f"{PLATE}-disc"),
               slider={k: save(under(m.slide(extra=v, marks=i)), f"{PLATE}-slider-{k}") for i, (k, v) in enumerate(kinds.items())}, button=save(flat(m.button()), f"{PLATE}-button"))
    if SNAP:
        res["button_easy"] = save(flat(m.button(True)), f"{PLATE}-button-easy")
    (HERE/f"data/{PLATE}.json").write_text(json.dumps(res, indent=2) + "\n", newline="\n")
    fig, at = plt.figure(figsize=(16, 5.4)), (0, 0, 0)
    show(fig.add_subplot(131), [(ring, CUT, at), *((x, MOVE, at) for x in away)], PRESS, "Open: the opening is clear", zoom=1.2)
    show(fig.add_subplot(132), [(ring, CUT, at), *((x, MOVE, at) for x in shut), (home, STAMP, at)], PRESS, "Shut: the disc is held", zoom=1.2)
    show(fig.add_subplot(133), [(ring, CUT, at), *((x, MOVE, at) for x in shut)], UNDER, "From the blade side: closed pockets", zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .94, .01)
    fig.savefig(FIG/f"{PLATE}.png", dpi=120)


def both():
    """Plate 5: the thumb bolt and the hidden bolt in one ring of the real height, two places each, opposite each other; one disc for both."""
    R, TOP = 22.5, 17.0
    cyl = lambda r, a, b: cq.Solid.makeCylinder(r, b - a, V(0, 0, a))
    cone = lambda r0, r1, a, b: cq.Solid.makeCone(r0, r1, b - a, V(0, 0, a))
    makers = (thumb.Thumb, under.Under)*2
    sites = [dict(p=(R*math.cos(a), R*math.sin(a)), angle=math.degrees(a), stand=B["stands"][0], make=m) for a, m in zip((0, math.pi/2, math.pi, 3*math.pi/2), makers)]
    bore = cyl(R + GAP, -1, TOP + 1)
    ring = cyl(R + WALL, 0, 4).fuse(cone(R + WALL, R + GAP + .5, 4, TOP), cyl(R + BOLT_LIP, 0, 2.5), cone(R + BOLT_LIP, R + WALL, 2.5, 4))
    wall = [((R + WALL)*math.cos(a), (R + WALL)*math.sin(a)) for a in np.linspace(0, 2*math.pi, 361)]
    disc = cyl(R, 0, 4)
    for s in sites:
        disc = disc.cut(put(notch(), s))
    mods, ring = fit(ring, bore, wall, sites, [0.]*4)
    ring, disc = ring.clean(), disc.clean()
    shut, away, home, res = check("both", ring, bore, disc, mods, sites)
    res.update(note="Calculated from the CAD. Nothing printed.", places="thumb bolt and hidden bolt in turn", ring=save(ring, f"{PLATE}-ring"), disc=save(disc, f"{PLATE}-disc"),
               spring={k: dict(light=m.spring(-.1), normal=m.spring(), firm=m.spring(.1)) for k, m in (("thumb", thumb), ("hidden", under))}, bolt={})
    for k, m in (("thumb", thumb.Thumb), ("hidden", under.Under)):
        for kind, v in dict(light=dict(click=-.1, grooves=1), normal={}, firm=dict(click=.1, grooves=3)).items():
            b = m().bolt(0, **v).rotate(V(0, 0, 0), V(0, 1, 0), 90)
            q = b.BoundingBox()
            res["bolt"][f"{k}-{kind}"] = save(b.translate(V(-(q.xmin + q.xmax)/2, 0, -q.zmin)), f"{PLATE}-{k}-{kind}")
    (HERE/f"data/{PLATE}.json").write_text(json.dumps(res, indent=2) + "\n", newline="\n")
    fig, at = plt.figure(figsize=(16, 5.8)), (0, 0, 0)
    show(fig.add_subplot(131), [(ring, CUT, at), *((x, MOVE, at) for x in away)], PRESS, "Open, from the hand's side", zoom=1.2)
    show(fig.add_subplot(132), [(ring, CUT, at), *((x, MOVE, at) for x in shut), (home, STAMP, at)], PRESS, "Shut: the disc is held", zoom=1.2)
    show(fig.add_subplot(133), [(ring, CUT, at), *((x, MOVE, at) for x in shut)], UNDER, "Shut, from the blade side", zoom=1.2)
    fig.subplots_adjust(0, 0, 1, .94, .01)
    fig.savefig(FIG/f"{PLATE}.png", dpi=120)


if __name__ == "__main__":
    if BOTH:
        both()
    elif not HIDDEN:
        plate()
    if not BOTH and "plate" not in sys.argv[1:]:
        sets()

"""Where two swing latches fit on the study's 84 stamp outlines and on plain circles. Writes data/latch-placement.json and data/latch-sites.json.

Needs scripts/outlines.ts first. Run with a Python that has shapely:
    <validate python> docs/research/universal-locking-mechanism/cad/latch_place.py
Rules: everything but the shut nose stays inside the stamp's own edge in every position; 7.8 clear round the handle's middle (its base is
15 across); the shut nose reaches at least 2.0 past the stamp's edge over its whole tip; no other hole under the bridge. A pair faces each other
within 40 degrees, stands at least half the stamp's width apart, and is a left and a right one: turning the stamp by hand then always
pushes one of the two against its stop.
"""
import json
import math
from pathlib import Path

import numpy as np
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon
from shapely.prepared import prep

HERE = Path(__file__).resolve().parents[1]
ROOT = HERE.parents[2]
T = json.loads((HERE/"data/params.json").read_text(encoding="utf8"))["latch"]
D, TIP, SW = T["pivot"], T["pivot"] + T["reach"], T["swing"]
HANDLE, BITE = 7.8, 2.0


def sector(r, a0, a1, half):
    """Everything a straight arm of this half width and length sweeps."""
    pts = [(0, 0)] + [(r*math.cos(t), r*math.sin(t)) for t in np.radians(np.linspace(a0, a1, 30))]
    arm = lambda a: affinity.rotate(Polygon([(0, -half), (r, -half), (r, half), (0, half)]), a, origin=(0, 0)).intersection(Point(0, 0).buffer(r, 32))
    return Polygon(pts).union(arm(a0)).union(arm(a1))


def footprint():
    c = 18.0
    edge = [(D - .3 - c + math.sqrt(c*c - y*y), y) for y in np.linspace(-7.5, 10.2, 40)]
    bridge = Polygon([(-7.4, 10.2), (-7.4, 2.25), (-4.6, 0), (-3, -5), (0.2, -7.5), *edge])
    nose = affinity.rotate(Polygon([(0, -T["noseRoot"]), (T["hub"], -T["noseRoot"]), (TIP, -T["noseTip"]), (TIP, T["noseTip"]), (T["hub"], T["noseRoot"]), (0, T["noseRoot"])]), SW, origin=(0, 0)).intersection(Point(0, 0).buffer(TIP, 32))
    return affinity.translate(bridge.union(nose).union(sector(T["tabTo"], 180, 180 + SW, T["arm"])).union(Point(0, 0).buffer(T["hub"], 32)), -D, 0).buffer(0)


FOOT = {1: footprint()}
FOOT[-1] = affinity.scale(FOOT[1], 1, -1, origin=(0, 0))
TIPS = [(T["reach"], y) for y in (-T["noseTip"], 0, T["noseTip"])]


def sites(poly, handle, step=1.0):
    ring, inside, out = poly.exterior, prep(poly.buffer(.01)), []
    if not ring.is_ccw:
        ring = LineString(list(ring.coords)[::-1])
    h, n = Point(handle), int(ring.length/step)
    for i in range(n):
        d = ring.length*i/n
        p, a, b = (ring.interpolate(q % ring.length) for q in (d, d - 1.5, d + 1.5))
        base = math.degrees(math.atan2(b.y - a.y, b.x - a.x)) - 90
        for hand in (1, -1):
            for back, tilt in ((k, t) for k in (0, .2, .4, .6) for t in (0, 5, -5, 10, -10, 15, -15)):
                place = lambda g: affinity.translate(affinity.rotate(affinity.translate(g, -back, 0), base + tilt, origin=(0, 0)), p.x, p.y)
                f = place(FOOT[hand])
                if not inside.contains(f) or f.distance(h) < HANDLE:
                    continue
                if any(poly.contains(t) or poly.exterior.distance(t) < BITE for t in (place(Point(q)) for q in TIPS)):
                    continue
                out.append((dict(p=[p.x, p.y], n=base, angle=base + tilt, hand=hand, back=back, room=round(f.distance(h) - 7.5, 2)), f))
                break
    return out, n


def pair(found, size, handle):
    top, score = None, 0
    for i, (a, fa) in enumerate(found):
        for b, fb in found[i + 1:]:
            if a["hand"] == b["hand"]:
                continue
            turn = abs((a["n"] - b["n"] + 180) % 360 - 180)
            far = math.dist(a["p"], b["p"])
            if turn < 140 or far < .5*size or far - (180 - turn)/20 <= score or fa.distance(fb) < 1:
                continue
            top, score = (a, b), far - (180 - turn)/20
    return top


if __name__ == "__main__":
    rows, keep = [], {}
    for r in json.loads((ROOT/"tools/validate/out/lock-coupon/outlines.json").read_text()):
        poly = Polygon(r["outer"], r["holes"]).buffer(0)
        x0, y0, x1, y1 = poly.bounds
        found, n = sites(poly, r["handle"]) if r["pieces"] == 1 else ([], 1)
        got = pair(found, min(x1 - x0, y1 - y0), r["handle"])
        rows.append(dict(shape=r["shape"], mm=r["mm"], latches=2 if got else 0, edge_share=round(len({tuple(f[0]["p"]) for f in found})/n, 2), room_to_handle_mm=min(s["room"] for s in got) if got else None))
        print(rows[-1], flush=True)
        if got:
            keep[f'{r["shape"]}{r["mm"]}'] = [{k: (v if not isinstance(v, float) else round(v, 4)) for k, v in s.items()} for s in got]
    rounds = []
    for d in np.arange(34, 46, .5):
        found, _ = sites(Point(0, 0).buffer(d/2, 128), (0, 0), 4)
        rounds.append(dict(mm=float(d), fits=bool(pair(found, d, (0, 0)))))
    by = {m: sum(r["latches"] == 2 for r in rows if r["mm"] == m) for m in (40, 50, 65, 75, 90, 110)}
    res = dict(note="Calculated from outlines, nothing printed.", outlines=len(rows), two_latches=sum(by.values()), by_size_of_14=by, smallest_round_mm=min(r["mm"] for r in rounds if r["fits"]), rows=rows)
    (HERE/"data/latch-placement.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")
    (HERE/"data/latch-sites.json").write_text(json.dumps(keep, indent=1) + "\n", newline="\n")
    print({k: v for k, v in res.items() if k != "rows"})

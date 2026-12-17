"""Checks of the four locks on plate 10 (options.py) on a straight piece of cutter: fits, travel, stops, way in. Writes data/options.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/options_check.py
"""
import json

import options as o
from parts import GAP, HERE, HOME, V, WALL, box, vol
from thumb import B as TB, notch

LIP, T, O = WALL + 7.0, o.TRAVEL, o.O
STAMP = box(-11, 0, -17, 17, 0, 4).cut(notch()).translate(V(0, 0, HOME))
BORE = box(-20, GAP, -20, 20, -9, 20)


def edge(m):
    c = box(GAP, WALL, -17, 17, 0, 17).fuse(box(GAP, LIP, -17, 17, 0, 2.5), m.body([(WALL - .5, -9), (WALL - .5, 9)]))
    for t in m.cuts():
        c = c.cut(t)
    return c.clean()


def way_in(part, cut, pivot, tilts=14):
    """From the open place out towards the hand: search over tilt (tail up), shift and lift. Rigid. Returns the largest tilt, or None."""
    c, turned, free = cut.intersect(box(-4, 40, -9, 9, -4, 4)), {}, {}

    def ok(n):
        if n not in free:
            a, x, z = n
            if a not in turned:
                turned[a] = part.rotate(pivot, V(pivot.x, 1, pivot.z), 3*a)
            free[n] = vol(turned[a].translate(V(.2*x, 0, .2*z)), c) < .004
        return free[n]
    start = (0, 0, 0)
    if not ok(start):
        return None
    seen, queue = {start: None}, [start]
    while queue and len(free) < 1500:
        queue.sort(key=lambda n: n[2] - .8*min(n[0], 9) - .5*n[1])
        n = queue.pop(0)
        if n[2] <= -18:
            most = 0
            while n:
                most, n = max(most, 3*n[0]), seen[n]
            return most
        for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1), (1, 1, 0), (1, 0, -1), (1, 1, -1), (0, 1, -1)):
            k = tuple(p + q for p, q in zip(n, d))
            if 0 <= k[0] <= tilts and -6 < k[1] < 45 and -19 <= k[2] < 4 and k not in seen and ok(k):
                seen[k] = n
                queue.append(k)
    return None


if __name__ == "__main__":
    so, one = o.Socket(), lambda x: bool(x.isValid() and len(x.Solids()) == 1)
    cut = edge(so)
    at = lambda s, x=0, y=0, z=0: s.translate(V(x, y, z))
    res = dict(note="Calculated from the CAD, rigid. Nothing printed.", socket_one_solid=one(cut))
    sl, flat, hs, plain, ls = o.switch(), o.switch(hill=False), o.horseshoe(), o.horseshoe(bumps=False), o.lid("switch")
    fixed = (cut, plain, ls)
    res["switch"] = dict(
        one_solid=[one(x) for x in (sl, hs, ls)],
        fixed_parts_overlap_mm3=round(vol(hs, cut) + vol(ls, cut) + vol(hs, ls), 4),
        travel_overlap_without_bumps_mm3=round(max(vol(at(flat, T*i/6), f) for i in range(7) for f in fixed), 4),
        bump_lean_at_both_ends_mm3=[round(vol(at(sl, q), hs), 3) for q in (0, T)], bump_on_the_hill_mm3=round(vol(at(sl, T/2), hs), 3),
        past_the_stops_mm3=dict(shut=round(vol(at(flat, -.4), cut), 2), open=round(vol(at(flat, T + .4), plain), 2), open_on_cover=round(vol(at(flat, T + .4), ls), 2)),
        pulled_up_mm3=round(vol(at(flat, T/2, 0, -.6), ls), 2), in_stamp_mm3=round(vol(sl, STAMP), 4), in_the_opening_when_open_mm3=round(vol(at(sl, T), BORE), 4),
        tilt_to_put_in_deg=way_in(at(flat, T), cut.fuse(plain), V(7, 0, 2)), spring={k: o.spring(e) for k, e in dict(soft=-.2, middle=0, firm=.2).items()})
    print(res["switch"], flush=True)
    br, ld = o.bar(), o.lid("dial")
    for name, lever in (("dial", False), ("lever", True)):
        turns = list(range(0, 360 if not lever else 181, 30))
        d = {t: o.dial(t, lever) for t in turns}
        res[name] = dict(
            one_solid=[one(x) for x in (d[0], br, ld)],
            all_the_way_round_mm3=round(max(vol(d[t], cut) + vol(d[t], ld) + vol(d[t], at(br, o.slide_at(t))) + vol(at(br, o.slide_at(t)), cut) + vol(at(br, o.slide_at(t)), ld) for t in turns), 4),
            bolt_pushed_back_by_0_4_mm3=dict(shut=round(vol(d[0], at(br, .4)), 2), open=round(vol(d[180], at(br, T - .4)), 2)),
            pulled_up_mm3=round(vol(at(d[0], 0, 0, -.6), ld), 2), pushed_in_mm3=round(vol(at(d[0], 0, 0, .6), at(br, 0)), 2),
            in_the_opening_when_open_mm3=round(vol(at(br, T), BORE), 4), in_stamp_mm3=round(vol(br, STAMP), 4), bolt_moves_if_the_knob_turns_20_deg_mm=round(o.slide_at(20), 2))
        print(name, res[name], flush=True)
    res["dial"]["tilt_to_put_bolt_in_deg"] = way_in(at(br, T), cut, V(7, 0, 2))
    print(res["dial"]["tilt_to_put_bolt_in_deg"], flush=True)
    res["cover"] = dict(pulled_up_mm3=round(vol(at(ls, 0, 0, -.3), cut), 2), pulled_out_mm3=round(vol(at(ls, .6), cut), 3), hooks_only=True)
    st = o.Stopped()
    c2 = edge(st)
    bolt = lambda q, **k: st.bolt(q, height=2.0, **k)
    wall = st.stopper(-.03)
    res["stopper"] = dict(one_solid=[one(x) for x in (c2, bolt(0), wall)], stopper_in_cutter_mm3=round(vol(wall, c2), 4), travel_mm3=round(max(vol(bolt(TB["travel"]*i/5, ridge=False), c2) + vol(bolt(TB["travel"]*i/5, ridge=False), wall) for i in range(6)), 4),
                          past_open_mm3=round(vol(bolt(TB["travel"] + .5, ridge=False), wall), 2), stopper_pushed_out_mm3=round(vol(at(wall, .4), c2), 2), in_stamp_mm3=round(vol(bolt(0), STAMP), 4), in_the_opening_when_open_mm3=round(vol(bolt(TB["travel"]), BORE), 4))
    print(res["cover"], res["stopper"])
    res["size_beyond_7mm_rim"] = dict(stopper=round(st.X1 - LIP, 2), others=round(o.X1 - LIP, 2))
    (HERE/"data/options.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")

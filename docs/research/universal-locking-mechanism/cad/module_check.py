"""Checks of the lock module (module.py): solids, gaps as printed, stops, the stamp already printed, and the way in by tilting. Writes data/module.json.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/module_check.py
"""
import json

import module as m
from parts import GAP, HERE, HOME, V, WALL, box, vol
from thumb import notch

B, T = m.B, m.TRAVEL
LIP = WALL + B["lipExtension"]
STAMP = box(-11, 0, -17, 17, 0, 4).cut(notch()).translate(V(0, 0, HOME))


def edge():
    """A straight piece of cutter with the opening for one module."""
    so = m.Socket()
    c = box(GAP, WALL, -17, 17, 0, 17).fuse(box(GAP, LIP, -17, 17, 0, 2.5), so.body([(WALL - .5, -9), (WALL - .5, 9)]))
    for t in so.cuts():
        c = c.cut(t)
    return c.clean()


def way_out(cut, frame):
    """Search over tilt (front end up, towards the hand), shift and lift, with the hooks pushed in. Rigid."""
    y = m.Y3
    part = m.seat(frame).intersect(box(-9, 40, -y, y, -9, 9)).fuse(m.bolt(T).intersect(box(-9, 40, -9, 9, 0, 9)))
    part, c = part.intersect(box(-9, 40, 0, 9, -9, 9)), cut.intersect(box(-1, 40, 0, 9, -1, 4))          # half is enough
    pivot, turned, free = V(m.XM, 0, 1.5), {}, {}

    def ok(n):
        if n not in free:
            a, x, z = n
            if a not in turned:
                turned[a] = part.rotate(pivot, V(pivot.x, 1, pivot.z), -3*a)
            free[n] = vol(turned[a].translate(V(.1*x, 0, .2*z)), c) < .003
        return free[n]

    start = (0, 0, 0)
    assert ok(start)
    seen, queue = {start: None}, [start]
    while queue:
        queue.sort(key=lambda n: (n[2] + .35*n[1]*(n[0] > 2) - 1.5*min(n[0], 5)))
        n = queue.pop(0)
        if n[2] <= -16:
            path = []
            while n:
                path.append(dict(tilt_deg=3*n[0], x=round(.1*n[1], 2), z=round(.2*n[2], 2)))
                n = seen[n]
            return path[::-1]
        for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1), (1, -1, 0), (1, 1, 0), (1, 0, -1)):
            k = tuple(a + b for a, b in zip(n, d))
            if 0 <= k[0] <= 10 and abs(k[1]) < 20 and -17 <= k[2] < 5 and k not in seen and len(free) < 900 and ok(k):
                seen[k] = n
                queue.append(k)
    return None


if __name__ == "__main__":
    s, smooth, f, cut = m.slider(), m.slider(bumps=False), m.frame(), edge()
    at = lambda q, b=s: b.translate(V(q, 0, 0))
    seated = m.seat(f)
    one = lambda x: bool(x.isValid() and len(x.Solids()) == 1)
    res = dict(
        note="Calculated from the CAD, rigid. Nothing printed.",
        one_solid=dict(slider=one(s), frame=one(f), cutter=one(cut)),
        smallest_gap_as_printed_mm=round(at(T).distance(f), 3),
        shut_bumps_lean_mm3=round(vol(s, f), 3), shut_without_bumps_mm3=round(vol(smooth, f), 4),
        travel_without_bumps_mm3=round(max(vol(at(T*i/6, smooth), f) for i in range(7)), 4),
        past_the_stops_mm3=dict(out=round(vol(at(T + 1, smooth), f), 2), into_the_opening=round(vol(at(-.8, smooth), f), 2)),
        lifted_off_the_spine_mm3={k: round(vol(at(T/2, smooth).translate(V(0, 0, d)), f), 2) for k, d in (("to the hand", 1.), ("to the blade", -1.))},
        in_the_opening_when_open_mm3=round(vol(m.bolt(T), box(-20, GAP, -20, 20, -9, 20)), 4),
        nose_in_the_stamp_already_printed_mm3=round(vol(m.bolt(0), STAMP), 4),
        module_in_cutter_mm3=round(vol(seated, cut) + max(vol(m.bolt(T*i/3), cut) for i in range(4)), 4),
        module_held_mm3={k: round(vol(seated.translate(V(*d)), cut), 2) for k, d in (("pulled to the hand", (0, 0, -.5)), ("pushed to the blade", (0, 0, .5)), ("pulled outwards", (.5, 0, 0)))},
        size_mm=dict(beyond_7mm_rim=round(m.X1 - LIP, 2), width=round(2*m.EAR, 2), thickness=round(m.ZB + .1, 2)),
        spring={f"friction {mu}": m.spring(0, mu) for mu in (.2, .35, .5)})
    print(json.dumps(res, indent=1), flush=True)
    res["way_out"] = way_out(cut, f)
    print(res["way_out"])
    (HERE/"data/module.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")

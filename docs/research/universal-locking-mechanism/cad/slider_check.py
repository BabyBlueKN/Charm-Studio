"""Can the slider be laid in, and can the finished bolt come out? Rigid search. Writes data/slider-moves.json, or data/snap-moves.json for version 3.

    <CadQuery python> docs/research/universal-locking-mechanism/cad/slider_check.py [snap]
"""
import json
import sys

from parts import GAP, HERE, V, WALL, box, vol

SNAP = "snap" in sys.argv[1:] or "snap_figure" in sys.argv[0]
if SNAP:
    from snap import B, Snap as Slider, TOP, TRAVEL
else:
    from slider import B, Slider, TOP, TRAVEL

LIP = WALL + B["lipExtension"]


def edge(m):
    c = box(GAP, WALL, -17, 17, 0, 17).fuse(box(GAP, LIP, -17, 17, 0, 2.5), m.body([(WALL - .5, -9), (WALL - .5, 9)]))
    for t in m.cuts():
        c = c.cut(t)
    return c.clean()


def way_in(m, cut):
    """Search over tilt, shift and lift from the open place to a place free above the rim."""
    s, pivot = m.slide(), V(m.x1, 0, 1.3)
    turned, free = {}, {}

    def ok(n):
        if n not in free:
            a, x, z = n
            if a not in turned:
                turned[a] = s.rotate(pivot, V(pivot.x, 1, pivot.z), -2*a)
            free[n] = vol(turned[a].translate(V(.25*x, 0, .25*z)), cut) < .002
        return free[n]

    start = (0, 14 if SNAP else 13, 1)          # 3.25 open, lifted by 0.25 so that the ridges are out of the grooves
    if not ok(start):
        start = (0, 13, 2)
    seen, todo = {start: None}, [start]
    while todo:
        n = todo.pop(0)
        if n[2] >= 24:
            path = []
            while n:
                path.append(dict(tilt_deg=2*n[0], shift_mm=.25*n[1], lift_mm=.25*n[2]))
                n = seen[n]
            return path[::-1]
        for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1), (1, 0, 1), (-1, 0, 1), (0, 1, 1), (1, 1, 1)):
            q = tuple(u + v for u, v in zip(n, d))
            if q not in seen and 0 <= q[0] <= 14 and 0 <= q[1] <= 40 and 0 <= q[2] <= 24 and ok(q):
                seen[q] = n
                todo.append(q)
    return None


if __name__ == "__main__":
    m = Slider()
    cut = edge(m)
    path = way_in(m, cut)
    b = m.bolt(0, ridge=False)
    # finished bolt pushed 0.4 past its open stop, or 0.4 past shut, in every attitude its play allows: it must always hit
    hold = {k: round(min(vol(b.rotate(V(5, 0, .6), V(5, 1, .6), a).translate(V(q, y, z)), cut) for a in (-4, -2, 0, 2, 4) for y in (-.2, 0, .2) for z in (-.14, 0, .14)), 2) for k, q in (("out", TRAVEL + .5), ("in", -.5))}
    # the slot seen from the hand's side: what of it the button leaves uncovered
    slot = box(m.slot0, m.slot1, -B["post"]/2 - B["neckGap"], B["post"]/2 + B["neckGap"], TOP - .3, TOP - .2)
    bare = {k: round(slot.Volume() - vol(slot, m.button().translate(V(q, 0, 0))), 4) for k, q in (("shut", 0), ("half way", TRAVEL/2), ("open", TRAVEL))}
    res = dict(note="Calculated from the CAD, rigid. Nothing printed.", slider_way_out_of_empty_pocket=path, steps=path and len(path), largest_tilt_deg=path and max(p["tilt_deg"] for p in path), overlap_past_the_stops_mm3=hold, uncovered_slot=bare)
    print({k: v for k, v in res.items() if k != "slider_way_out_of_empty_pocket"}, path and path[::4])
    (HERE/"data/snap-moves.json" if SNAP else HERE/"data/slider-moves.json").write_text(json.dumps(res, indent=1) + "\n", newline="\n")

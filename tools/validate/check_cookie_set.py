"""Independent section check for a single upright R23.5 stamp/cutter/handle STL."""
import argparse
from pathlib import Path

import numpy as np
import trimesh


def section_spans(cutter, height):
    """Find the spans of closed section loops without a SciPy dependency."""
    segments = trimesh.intersections.mesh_plane(
        cutter, [0, 0, 1], [0, 0, cutter.bounds[0, 2] + height]
    )
    graph = {}
    for edge in segments:
        a, b = [tuple(np.round(point[:2], 7)) for point in edge]
        if a == b:
            continue
        graph.setdefault(a, set()).add(b)
        graph.setdefault(b, set()).add(a)
    if any(len(neighbours) != 2 for neighbours in graph.values()):
        raise ValueError(f"Open or branching section at {height} mm")
    spans = []
    while graph:
        stack = [next(iter(graph))]
        points = []
        while stack:
            point = stack.pop()
            if point in graph:
                points.append(point)
                stack.extend(graph.pop(point))
        spans.append(float(max(np.ptp(points, axis=0))))
    return sorted(spans)


def spans_at(cutter, height):
    spans = section_spans(cutter, height)
    if len(spans) != 2:
        raise ValueError(f"Expected two loops at {height} mm, got {len(spans)}")
    return sorted(spans)


def check_v6(parts, stamp_span):
    """V6.1 section and upright orientation checks on a conventional deboss set."""
    def part(height):
        hits = [p for p in parts if abs(p.extents[2] - height) <= 0.01]
        if len(hits) != 1:
            raise ValueError(f"Expected a single {height} mm high part")
        return hits[0]

    def near(value, target, name):
        if not np.isfinite(value) or abs(value - target) > 0.01:
            raise ValueError(f"{name} measured {value} mm, expected {target} mm")

    stamp, grip = part(7), part(20.66)
    near(max(stamp.extents[:2]), stamp_span, "Finished stamp")
    for span in grip.extents[:2]:
        near(span, 30.00, "Upright handle base")
    near(grip.bounds[0, 2], 0, "Handle bed contact")
    pilot = section_spans(stamp, 0.21)
    floor = section_spans(stamp, 2.495)
    for loops, height, diameter in [(pilot, 0.21, 29.60), (floor, 2.495, 29.20)]:
        if len(loops) != 3:
            raise ValueError(f"Expected boss, socket and backing at {height} mm")
        near(loops[1], diameter, "Socket diameter")
    for z in [2.505, 3.995]:
        web = section_spans(stamp, z)
        if len(web) != 1:
            raise ValueError(f"Unexpected opening through backing at {z} mm")
        near(web[0], stamp_span, "Continuous web section")
    print(f"V6.1 deboss set, stamp {max(stamp.extents[:2]):.6f} mm, "
          f"pilot {pilot[1]:.6f} mm, near floor {floor[1]:.6f} mm, "
          f"upright handle {grip.extents[2]:.6f} mm")


def check(path, bore, v6_deboss_span=None):
    if not np.isfinite(bore) or bore <= 0:
        raise ValueError("Expected a positive inside dimension")
    parts = trimesh.load(path).split(only_watertight=False)
    if len(parts) != 3 or not all(p.is_volume for p in parts):
        raise ValueError("Expected three closed, consistently wound, positive volumes")
    if v6_deboss_span is not None:
        if not np.isfinite(v6_deboss_span) or v6_deboss_span <= 0:
            raise ValueError('Expected a positive V6 stamp size')
        check_v6(parts, v6_deboss_span)
    candidates = [p for p in parts if abs(p.extents[2] - 17) <= 0.01]
    if len(candidates) != 1:
        raise ValueError("Expected one upright 17 mm cutter")
    for z in (1, 10.5, 16.99):
        inside, outside = spans_at(candidates[0], z)
        print(f"Z {z:.2f} mm, inside {inside:.6f} mm, outside {outside:.6f} mm")
        if abs(inside - bore) > 0.01:
            raise ValueError("Bore span out of tolerance")
        # Independent R23.5 section 2 check along the longest axis, away from hardware.
        target = 6 if z < 4 else 2 - 1.5 * (z - 4) / 13
        if abs((outside - inside) / 2 - target) > 0.01:
            raise ValueError("Lip or taper span out of tolerance")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stl", type=Path)
    parser.add_argument("--bore", required=True, type=float)
    parser.add_argument('--v6-deboss-span', type=float, help='Check the V6 deboss seat and expected stamp size in mm')
    args = parser.parse_args()
    check(args.stl, args.bore, args.v6_deboss_span)

"""Independent section check for a single upright R23.5 stamp/cutter/handle STL."""
import argparse
from pathlib import Path

import numpy as np
import trimesh


def spans_at(cutter, height):
    """Find the spans of the two closed section loops without a SciPy dependency."""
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
    if len(spans) != 2:
        raise ValueError(f"Expected two loops at {height} mm, got {len(spans)}")
    return sorted(spans)


def check(path, bore):
    if not np.isfinite(bore) or bore <= 0:
        raise ValueError("Expected a positive inside dimension")
    parts = trimesh.load(path).split(only_watertight=False)
    if len(parts) != 3 or not all(p.is_volume for p in parts):
        raise ValueError("Expected three closed, consistently wound, positive volumes")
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
    args = parser.parse_args()
    check(args.stl, args.bore)

"""Check manufacturing STL against the source outline with independent GEOS offsets."""
import json
from pathlib import Path

import networkx as nx
import numpy as np
from shapely import Polygon, LineString, hausdorff_distance, line_merge, MultiLineString
import trimesh

out = Path(__file__).parent / "out"
mesh = trimesh.load_mesh(out / "crown-cutter.stl")
assert mesh.is_volume and nx.is_connected(nx.Graph(mesh.edges_unique.tolist()))
assert np.allclose(mesh.bounds[:, 2], [0, 17], atol=0.001)
source = Polygon(json.loads((out / "crown-outline.json").read_text()))
assert source.is_valid
bore = source.buffer(0.35, quad_segs=96)
for z in [0.1, 2.49, 2.51, 2.875, 3.25, 3.625, 3.99, 4.01, 7.25, 10.5, 13.75, 16.99]:
    segments = trimesh.intersections.mesh_plane(mesh, [0, 0, 1], [0, 0, z])
    xy = np.round(segments[:, :, :2], 8)
    merged = line_merge(MultiLineString([LineString(pair) for pair in xy if np.any(pair[0] != pair[1])]))
    rings = sorted(merged.geoms, key=lambda line: Polygon(line).area)
    assert len(rings) == 2 and all(line.is_ring for line in rings), z
    thickness = 2 + 4 * min(1, (4 - z) / 1.5) if z < 4 else 2 - 1.5 * (z - 4) / 13
    gap = rings[0].distance(source)
    inner = hausdorff_distance(rings[0], bore.exterior, densify=0.25)
    expected = Polygon(rings[0]).buffer(thickness, quad_segs=96)
    outer = hausdorff_distance(rings[1], expected.exterior, densify=0.25)
    print(f"Z={z:g} clearance={gap:.6f} bore error={inner:.6f} section error={outer:.6f}")
    assert gap >= 0.35 and max(inner, outer) <= 0.01, z

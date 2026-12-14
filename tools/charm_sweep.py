"""Rigid section checks for the supplied R23.3 straight joint coupons only."""
from itertools import combinations
import math

import numpy as np
from shapely import GeometryCollection, MultiLineString, Point, Polygon, line_merge
from shapely.affinity import rotate
import trimesh

# R23_3/DuoLock.scad assembly coordinates. These are local to the supplied coupons.
PIVOT = (-1.7, 0)
LEVELS = (-5.32, -5, -4.11, -3.98, -3.91, -3.25, -3.05, -2.8, -2, -1.94,
          -1.5, -0.51, -0.36, -0.349, -0.31, -0.251, -0.249, -0.151, -0.149,
          -0.01, 0.01, 0.121, 0.3, 0.6, 0.9, 1.049, 1.051, 1.149, 1.151,
          1.2, 1.5, 2, 2.5, 3, 3.549, 3.551, 3.66, 3.7, 3.81, 4, 4.89)
ANGLES = tuple(i / 4 for i in range(361))


def assemble(parts):
    """Invert the print transforms and assemble the two identical pin halves."""
    bodies = {}
    for name, original in parts.items():
        body = original.copy()
        role = name.split("_")[0]
        if role in ("Lever", "Rim", "stamp"):
            body.apply_transform(trimesh.transformations.rotation_matrix(-math.pi, [1, 0, 0]))
        elif role == "Jaw":
            body.apply_transform(trimesh.transformations.rotation_matrix(math.pi / 2, [0, 1, 0]))
        elif role == "Ring":
            body.apply_translation([*PIVOT, -5.35])
        elif role == "halfrod":
            body.apply_transform(trimesh.transformations.rotation_matrix(-math.pi / 2, [1, 0, 0]))
            partner = body.copy()
            partner.apply_transform(trimesh.transformations.rotation_matrix(math.pi, [0, 0, 1], point=[*PIVOT, 0]))
            bodies["second_half"] = partner
        else:
            raise ValueError(name)
        bodies[role] = body
    return bodies


def section(mesh, z):
    if not mesh.bounds[0, 2] < z < mesh.bounds[1, 2]:
        return GeometryCollection()
    # Every shared edge gets exactly one intersection, independent of face winding.
    edges = mesh.edges_unique
    above = mesh.vertices[:, 2] > z
    crossed = above[edges[:, 0]] != above[edges[:, 1]]
    faces = mesh.edges_unique_inverse.reshape(-1, 3)
    hits = crossed[faces]
    segments = faces[hits].reshape(-1, 2)
    p, q = mesh.vertices[edges[crossed]].transpose(1, 0, 2)
    t = ((z - p[:, 2]) / (q[:, 2] - p[:, 2]))[:, None]
    points = np.empty((len(edges), 2))
    points[crossed] = (p + t * (q - p))[:, :2]
    xy = points[segments]
    merged = line_merge(MultiLineString([pair for pair in xy if np.any(pair[0] != pair[1])]))
    rings = [merged] if merged.geom_type == "LineString" else list(merged.geoms)
    if not rings or any(not loop.is_ring for loop in rings):
        raise ValueError(f"Unresolved section at Z={z}")
    result = GeometryCollection()
    for ring in rings:
        result = result.symmetric_difference(Polygon(ring))
    return result.simplify(1e-8)


def sweep(parts):
    bodies = assemble(parts)
    lever = bodies.pop("Lever")
    angles = [{"degrees": a, "cam_candidate_mm2": 0., "other_mm2": 0.} for a in ANGLES]
    peaks = {}
    static = {}
    cam_mask = Point(8.1, 0).buffer(1.91, quad_segs=64)

    def record(table, pair, area, z, angle=None):
        if pair not in table or table[pair]["mm2"] < area:
            table[pair] = {"mm2": area, "z_mm": z, "degrees": angle}

    for z in LEVELS:
        fixed = {name: section(mesh, z) for name, mesh in bodies.items()}
        for (a, x), (b, y) in combinations(fixed.items(), 2):
            record(static, a + "/" + b, x.intersection(y).area, z)
        arm = section(lever, z)
        if arm.is_empty:
            continue
        dimple = arm.intersection(cam_mask) if z < 1.15 else GeometryCollection()
        for entry in angles:
            a = entry["degrees"]
            moving = rotate(arm, a, origin=PIVOT)
            cam = rotate(dimple, a, origin=PIVOT) if not dimple.is_empty else dimple
            for name, obstacle in fixed.items():
                if obstacle.is_empty:
                    continue
                hit = moving.intersection(obstacle)
                # Only the dimple below the bearing face may touch these two tracks.
                candidate = hit.intersection(cam).area if name in ("Rim", "Jaw") else 0.
                other = max(0., hit.area - candidate)
                for key, area in (("cam_candidate_mm2", candidate), ("other_mm2", other)):
                    entry[key] = max(entry[key], area)
                    record(peaks, name + "/" + key, area, z, a)

    return {"scope": "Unscaled straight coupon only. Sampled section areas, not contact forces or continuous clearance.",
            "parts": list(parts), "levels_mm": LEVELS, "peak_static": static, "peak_moving": peaks,
            "unexpected_overlap": any(v["mm2"] > 1e-6 for v in static.values()) or any(a["other_mm2"] > 1e-6 for a in angles),
            "angles": angles}



def viewer(parts, report):
    """Embed the installed MIT-licensed renderer and verified meshes for offline use."""
    from base64 import b64encode
    import json
    from pathlib import Path

    root = Path(__file__).resolve().parent
    three = root.parent / "node_modules" / "three"

    def module(path):
        source = (three / path).read_text(encoding="utf-8").replace("'./three.core.js'", "'three-core'")
        return "data:text/javascript;base64," + b64encode(source.encode()).decode()

    imports = {"three-core": module("build/three.core.js"), "three": module("build/three.module.js"),
               "orbit": module("examples/jsm/controls/OrbitControls.js")}
    style = {"Lever": ("#ffac51", [0, 0, 9]), "Rim": ("#6ebbd8", [-5, 0, 0]),
             "stamp": ("#e7dfcd", [9, 0, -8]), "Jaw": ("#67dbad", [6, 0, 3]),
             "Ring": ("#f67889", [-5, 0, -11]), "halfrod": ("#afa7f8", [-5, 4, 15]),
             "second_half": ("#d1bcff", [-5, -4, 15])}
    labels = {n.split("_")[0]: n.replace("_", " ") for n in parts}
    labels.update(stamp="Stamp coupon", halfrod="Pin half A", second_half="Pin half B")
    objects = []
    for role, mesh in assemble(parts).items():
        color, offset = style[role]
        objects.append(dict(role=role, name=labels[role], color=color, offset=offset,
                            vertices=mesh.vertices.flatten().tolist(), faces=mesh.faces.flatten().tolist()))
    data = dict(parts=objects, pivot=PIVOT[0], angles=report["angles"], levels=len(LEVELS),
                unexpected=report["unexpected_overlap"])
    html = (root / "charm_joint.html").read_text(encoding="utf-8")
    return (html.replace("__IMPORTS__", json.dumps({"imports": imports}))
            .replace("__JOINT__", json.dumps(data))
            .replace("__LICENSE__", (three / "LICENSE").read_text(encoding="utf-8"))).encode()

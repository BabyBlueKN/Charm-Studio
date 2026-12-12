"""Select unscaled R23.3 fit trials from the verified kit. Never runs embedded code."""
import argparse
import hashlib
import io
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

import networkx as nx
import trimesh

KIT = (Path(__file__).resolve().parents[1] / "reference/charm-cookie-cutter/R23.3-P1"
       / "Charm_Cookie_Cutter_Standard_R23_3_Reference_Kit.zip")
DIGEST = "bb9c2928a492f3a412f49eab1aa8ff3356995fa4d9db1e1811b3b5455183cd87"


def package():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--jaw", choices=["standard", "firm"], default="firm")
    parser.add_argument("--fit", choices=["0.00", "0.05", "0.10"], default="0.05")
    parser.add_argument("--ear", choices=["5.00", "5.05", "5.10"], default="5.05")
    parser.add_argument("--lever", choices=["5_B5.05", "5_B5.10", "5_B5.15", "7_B5.10", "9_B5.10"], default="7_B5.10")
    parser.add_argument("--ring", choices=["315_7.1", "330_7.1", "345_7.1", "330_7.7"], default="315_7.1")
    parser.add_argument("--sweep", action="store_true", help="Include sampled straight-joint sweep.json")
    parser.add_argument("--viewer", action="store_true", help="Include offline joint.html and sweep.json")
    args = parser.parse_args()
    source = KIT.read_bytes()
    if hashlib.sha256(source).hexdigest() != DIGEST:
        raise ValueError("Reference kit digest mismatch")
    parts = {}
    meshes = {}
    manifest = {"source_sha256": DIGEST, "status": "Geometry only. Single joint trial. Physical qualification NOT RUN.",
                "instructions": "Use native A1 0.4 PETG, solid infill. Keep supplied orientation. Place each part on bed and inspect all bridges before testing."}
    names = [f"Jaw_{args.jaw}_{args.fit}", f"Lever_L{args.lever}", f"Rim_B{args.ear}",
             f"Ring_{args.ring}", "stamp", "halfrod"]
    with ZipFile(io.BytesIO(source)) as archive:
        for name in names:
            data = archive.read(f"Reference/R23_3/{name}.stl")
            mesh = trimesh.load_mesh(io.BytesIO(data), file_type="stl")
            if not mesh.is_volume or not nx.is_connected(nx.Graph(mesh.face_adjacency.tolist())):
                raise ValueError(f"Invalid coupon {name}")
            meshes[name] = mesh
            copies = 2 if name == "halfrod" else 1
            manifest[name] = {"copies": copies, "sha256": hashlib.sha256(data).hexdigest(),
                              "bounds_mm": mesh.bounds.tolist(), "volume_mm3": mesh.volume}
            for i in range(copies):
                parts[f"{name}-{i+1}.stl"] = data
    if args.sweep or args.viewer:
        from charm_sweep import sweep
        report = sweep(meshes)
        parts["sweep.json"] = json.dumps(report, indent=2).encode()
        manifest["unexpected_sampled_overlap"] = report["unexpected_overlap"]
        if args.viewer:
            from charm_sweep import viewer
            parts["joint.html"] = viewer(meshes, report)
        print("Unexpected sampled overlap:", report["unexpected_overlap"])
    with ZipFile(args.output, "x", compression=ZIP_DEFLATED) as out:
        for name, data in parts.items():
            out.writestr(name, data)
        out.writestr("manifest.json", json.dumps(manifest, indent=2))


if __name__ == "__main__":
    package()

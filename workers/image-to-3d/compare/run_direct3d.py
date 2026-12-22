"""One Direct3D-V3 run: VecShape makes the rough shape from the colour picture, then Direct3D-V3 1.1
rebuilds it in detail from the clay (or colour) picture. Shape only: the model has no colours.
Usage: run_direct3d.py colour.png clay.png out_dir [--resolution 1024|1536] [--faces N]"""
import argparse, json, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent / "compare" / "Direct3D-V3"))
sys.path.insert(0, "/workspace/charm-image-to-3d/compare/Direct3D-V3")
import torch
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument("colour"); parser.add_argument("clay"); parser.add_argument("out")
parser.add_argument("--resolution", type=int, default=1024)
parser.add_argument("--faces", type=int, default=800_000)
args = parser.parse_args()
out = Path(args.out); out.mkdir(parents=True, exist_ok=True)
times = {}
began = time.monotonic()
from direct3d.utils.inputs import generate_coarse_mesh, load_vecshape
from direct3d import Direct3DV3Pipeline
vecshape = load_vecshape("wushuang98/VecShape", "cuda")
times["vecshapeLoad"] = round(time.monotonic() - began, 1)
t = time.monotonic()
coarse = generate_coarse_mesh(vecshape, Image.open(args.colour), 2026)
coarse.export(out / "vecshape.glb")
times["vecshape"] = round(time.monotonic() - t, 1)
del vecshape; torch.cuda.empty_cache()
t = time.monotonic()
pipe = Direct3DV3Pipeline.from_pretrained("wushuang98/Direct3D-V3-1.1").to("cuda")
times["direct3dLoad"] = round(time.monotonic() - t, 1)
for name, picture in (("clay", args.clay), ("colour", args.colour)):
    if name == "clay" and args.clay == "-":
        continue
    t = time.monotonic()
    mesh = pipe(Image.open(picture), coarse, resolution=args.resolution, target_faces=args.faces)
    mesh.export(out / f"direct3d-{name}.glb")
    times[f"direct3d-{name}"] = round(time.monotonic() - t, 1)
    times[f"faces-{name}"] = int(len(mesh.faces))
times["peakGB"] = round(torch.cuda.max_memory_allocated() / 2**30, 1)
(out / "times.json").write_text(json.dumps(times))
print(json.dumps(times))

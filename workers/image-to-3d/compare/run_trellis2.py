"""TRELLIS.2-4B: picture -> textured GLB. Usage: run_trellis2.py <picture> <out.glb>. Needs HF_TOKEN."""
import json, os, sys, time

os.environ["PYTORCH_CUDA_ALLOC_CONF"] = "expandable_segments:True"
ROOT = "/workspace/charm-image-to-3d/compare/TRELLIS.2"
os.chdir(ROOT)
sys.path.insert(0, ROOT)
import o_voxel
from PIL import Image
from trellis2.pipelines import Trellis2ImageTo3DPipeline

picture, out = sys.argv[1], sys.argv[2]
times = {}
began = time.monotonic()
pipeline = Trellis2ImageTo3DPipeline.from_pretrained("microsoft/TRELLIS.2-4B")
pipeline.cuda()
times["loadSeconds"] = round(time.monotonic() - began, 1)
began = time.monotonic()
mesh = pipeline.run(Image.open(picture))[0]
mesh.simplify(16777216)
times["generateSeconds"] = round(time.monotonic() - began, 1)
began = time.monotonic()
glb = o_voxel.postprocess.to_glb(vertices=mesh.vertices, faces=mesh.faces, attr_volume=mesh.attrs, coords=mesh.coords,
                                 attr_layout=mesh.layout, voxel_size=mesh.voxel_size, aabb=[[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]],
                                 decimation_target=300000, texture_size=2048, remesh=True, remesh_band=1, remesh_project=0)
glb.export(out)
times["bakeSeconds"] = round(time.monotonic() - began, 1)
print(json.dumps({"model": "TRELLIS.2-4B", "faces": int(len(glb.faces)), **times}))

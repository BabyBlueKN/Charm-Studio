"""Paints a shape GLB with Hunyuan3D-2's full paint model and scales it like the worker.
Usage (in the worker's venv): paint_hunyuan2.py <picture> <shape.glb> <out.glb> [faces] [paint subfolder]
The full paint model leaves grey specks in the 3D Editor (measured 2026-12-20 at 60k and 150k
faces); the turbo one ("hunyuan3d-paint-v2-0-turbo") does not."""
import json, os, sys, time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import trimesh
from hy3dgen.rembg import BackgroundRemover
from hy3dgen.shapegen import DegenerateFaceRemover, FaceReducer, FloaterRemover
from hy3dgen.texgen import Hunyuan3DPaintPipeline
from pipeline import MODEL, open_picture, place

picture_path, shape_path, out = sys.argv[1:4]
faces = int(sys.argv[4]) if len(sys.argv) > 4 else 150000
subfolder = sys.argv[5] if len(sys.argv) > 5 else "hunyuan3d-paint-v2-0-turbo"
times = {}
began = time.monotonic()
paint = Hunyuan3DPaintPipeline.from_pretrained(MODEL, subfolder=subfolder)
times["loadSeconds"] = round(time.monotonic() - began, 1)
picture = open_picture(open(picture_path, "rb").read())
if picture.getchannel("A").getextrema()[0] == 255:
    picture = BackgroundRemover()(picture.convert("RGB"))
mesh = trimesh.load(shape_path, force="mesh")
mesh = DegenerateFaceRemover()(FloaterRemover()(mesh))
mesh = FaceReducer()(mesh, max_facenum=faces)
began = time.monotonic()
mesh = paint(mesh, image=picture)
times["paintSeconds"] = round(time.monotonic() - began, 1)
mesh = place(mesh, 60)
mesh.export(out)
print(json.dumps({"painter": subfolder, "faces": int(len(mesh.faces)), **times}))

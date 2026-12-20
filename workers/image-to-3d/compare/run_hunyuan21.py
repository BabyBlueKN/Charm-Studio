"""Hunyuan3D-2.1: picture -> textured GLB. Usage: run_hunyuan21.py <picture> <out.glb>"""
import json, os, sys, time, types

# mesh_utils imports Blender only for OBJ -> GLB, which this script does with trimesh.
sys.modules.setdefault("bpy", types.ModuleType("bpy"))

ROOT = "/workspace/charm-image-to-3d/compare/Hunyuan3D-2.1"
os.chdir(ROOT)
sys.path[:0] = [os.path.join(ROOT, "hy3dshape"), os.path.join(ROOT, "hy3dpaint")]
from utils.torchvision_fix import apply_fix  # basicsr needs torchvision's old functional_tensor

apply_fix()
import trimesh
from PIL import Image
from hy3dshape.pipelines import Hunyuan3DDiTFlowMatchingPipeline
from hy3dshape.rembg import BackgroundRemover
from textureGenPipeline import Hunyuan3DPaintConfig, Hunyuan3DPaintPipeline

picture, out = sys.argv[1], sys.argv[2]
times = {}
began = time.monotonic()
shape = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained("tencent/Hunyuan3D-2.1")
conf = Hunyuan3DPaintConfig(max_num_view=9, resolution=768)
conf.realesrgan_ckpt_path = "hy3dpaint/ckpt/RealESRGAN_x4plus.pth"
conf.multiview_cfg_path = "hy3dpaint/cfgs/hunyuan-paint-pbr.yaml"
conf.custom_pipeline = "hy3dpaint/hunyuanpaintpbr"
paint = Hunyuan3DPaintPipeline(conf)
times["loadSeconds"] = round(time.monotonic() - began, 1)
image = Image.open(picture).convert("RGBA")
if image.getchannel("A").getextrema()[0] == 255:
    image = BackgroundRemover()(image.convert("RGB"))
work = "/tmp/h21"
os.makedirs(work, exist_ok=True)
image.save(f"{work}/picture.png")
began = time.monotonic()
mesh = shape(image=image, num_inference_steps=50, octree_resolution=384, guidance_scale=5.0)[0]
mesh.export(f"{work}/shape.glb")
times["shapeSeconds"] = round(time.monotonic() - began, 1)
began = time.monotonic()
obj = paint(mesh_path=f"{work}/shape.glb", image_path=f"{work}/picture.png", output_mesh_path=f"{work}/textured.obj", save_glb=False)
times["paintSeconds"] = round(time.monotonic() - began, 1)
textured = trimesh.load(obj, force="mesh")
textured.export(out)
print(json.dumps({"model": "Hunyuan3D-2.1", "faces": int(len(textured.faces)), **times}))

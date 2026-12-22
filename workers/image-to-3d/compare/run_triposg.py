"""TripoSG: picture -> untextured GLB. Usage: run_triposg.py <picture> <out.glb>"""
import json, os, sys, time

ROOT = "/workspace/charm-image-to-3d/compare/TripoSG"
os.chdir(ROOT)
sys.path.insert(0, ROOT)
import torch
from huggingface_hub import snapshot_download
from scripts.briarmbg import BriaRMBG
from scripts.inference_triposg import run_triposg
from triposg.pipelines.pipeline_triposg import TripoSGPipeline

picture, out = sys.argv[1], sys.argv[2]
times = {}
began = time.monotonic()
weights = snapshot_download("VAST-AI/TripoSG", local_dir="pretrained_weights/TripoSG")
rmbg_weights = snapshot_download("briaai/RMBG-1.4", local_dir="pretrained_weights/RMBG-1.4")
rmbg = BriaRMBG.from_pretrained(rmbg_weights).to("cuda")
rmbg.eval()
pipe = TripoSGPipeline.from_pretrained(weights).to("cuda", torch.float16)
times["loadSeconds"] = round(time.monotonic() - began, 1)
began = time.monotonic()
mesh = run_triposg(pipe, image_input=picture, rmbg_net=rmbg, seed=42, num_inference_steps=50, guidance_scale=7.0, faces=-1)
mesh.export(out)
times["shapeSeconds"] = round(time.monotonic() - began, 1)
print(json.dumps({"model": "TripoSG", "faces": int(len(mesh.faces)), **times}))

"""TRELLIS-image-large: picture -> textured GLB. Usage: run_trellis.py <picture> <out.glb>"""
import json, os, sys, time

os.environ.setdefault("ATTN_BACKEND", "xformers")
os.environ.setdefault("SPCONV_ALGO", "native")
sys.path.insert(0, "/workspace/charm-image-to-3d/compare/TRELLIS")
import xformers.ops.fmha as fmha  # TRELLIS expects BlockDiagonalMask where older xformers kept it
from xformers.ops.fmha.attn_bias import BlockDiagonalMask

fmha.BlockDiagonalMask = BlockDiagonalMask
from PIL import Image
from trellis.pipelines import TrellisImageTo3DPipeline
from trellis.utils import postprocessing_utils

picture, out = sys.argv[1], sys.argv[2]
times = {}
began = time.monotonic()
pipeline = TrellisImageTo3DPipeline.from_pretrained("microsoft/TRELLIS-image-large")
pipeline.cuda()
times["loadSeconds"] = round(time.monotonic() - began, 1)
began = time.monotonic()
outputs = pipeline.run(Image.open(picture), seed=1,
                       sparse_structure_sampler_params={"steps": 25, "cfg_strength": 7.5},
                       slat_sampler_params={"steps": 25, "cfg_strength": 3})
times["generateSeconds"] = round(time.monotonic() - began, 1)
began = time.monotonic()
glb = postprocessing_utils.to_glb(outputs["gaussian"][0], outputs["mesh"][0], simplify=0.9, texture_size=2048)
glb.export(out)
times["bakeSeconds"] = round(time.monotonic() - began, 1)
print(json.dumps({"model": "TRELLIS-image-large", "faces": int(len(glb.faces)), **times}))

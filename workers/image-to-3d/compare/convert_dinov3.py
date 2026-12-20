"""Converts Meta's own DINOv3 ViT-L/16 LVD-1689M checkpoint (from Meta's download e-mail) to the
Hugging Face layout TRELLIS.2 loads, with transformers' own converter, which also checks the
converted model's output against Meta's published numbers before saving.
Usage (in the TRELLIS.2 venv): convert_dinov3.py <dinov3_vitl16_pretrain_lvd1689m-8aa4cbdd.pth> <out dir>
The checkpoint is under Meta's DINOv3 licence and stays on the GPU machine."""
import os
import sys
import types
import urllib.request

CONVERTER = ("https://raw.githubusercontent.com/huggingface/transformers/f262c71703eb138381d65ced86b3aaa496be0196/"
             "src/transformers/models/dinov3_vit/convert_dinov3_vit_to_hf.py")
checkpoint, out = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
source = urllib.request.urlopen(CONVERTER, timeout=60).read().decode()
converter = types.ModuleType("convert_dinov3_vit_to_hf")
exec(compile(source, "convert_dinov3_vit_to_hf.py", "exec"), converter.__dict__)
converter.hf_hub_download = lambda repo_id, filename: checkpoint  # Meta's file, not the gated Hugging Face repo
converter.convert_and_test_dinov3_checkpoint(types.SimpleNamespace(model_name="vitl16_lvd1689m", save_dir=out, push_to_hub=False))
print("converted to", os.path.join(out, "vitl16_lvd1689m"))

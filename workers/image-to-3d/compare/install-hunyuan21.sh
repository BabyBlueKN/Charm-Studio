#!/usr/bin/env bash
# Hunyuan3D-2.1 (Tencent): shape 2.1 and the PBR paint model. Own venv, PyTorch 2.5.1 as tested
# upstream. Blender (bpy) is left out: it only converts OBJ to GLB, which run_hunyuan21.py does with trimesh.
source "$(dirname "$0")/common.sh"
REV=82920d643c0dc2f7bfd7255f45f62d386edfe60c
cd "$CMP"
[ -d Hunyuan3D-2.1 ] || git clone -q https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1.git
git -C Hunyuan3D-2.1 checkout -q $REV
python -m venv venv-h21
. venv-h21/bin/activate
pip install -q --upgrade pip wheel setuptools
pip install -q torch==2.5.1 torchvision==0.20.1 --index-url https://download.pytorch.org/whl/cu124
grep -v -E '^(--extra-index-url|bpy|gradio|fastapi|uvicorn|deepspeed|tb_nightly|pythreejs)' Hunyuan3D-2.1/requirements.txt > req-h21.txt
pip install -q -r req-h21.txt
cd Hunyuan3D-2.1/hy3dpaint/custom_rasterizer && pip install -q --no-build-isolation -e . && cd -
cd Hunyuan3D-2.1/hy3dpaint/DifferentiableRenderer && bash compile_mesh_painter.sh && cd -
mkdir -p Hunyuan3D-2.1/hy3dpaint/ckpt
[ -f Hunyuan3D-2.1/hy3dpaint/ckpt/RealESRGAN_x4plus.pth ] || wget -q https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth -P Hunyuan3D-2.1/hy3dpaint/ckpt
python -c "import torch, custom_rasterizer; print('hunyuan21 install: ok', torch.__version__)"

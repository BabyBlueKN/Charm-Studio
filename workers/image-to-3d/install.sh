#!/usr/bin/env bash
# Installs Hunyuan3D-2 and TripoSG at pinned revisions and builds their CUDA parts. Used by the
# Dockerfile (image build) and by start.sh (a Pod started from the plain RunPod PyTorch image).
# Usage: install.sh <directory for the Hunyuan3D-2 code> <directory for the TripoSG code>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CODE="$1"
TRIPOSG="$2"
REV="${CHARM_HUNYUAN_REV:-f8db63096c8282cb27354314d896feba5ba6ff8a}"
TRIPOSG_REV="${CHARM_TRIPOSG_REV:-fc5c40990181e2a756c4e0b1c2f4d6b5202faf8c}"
# Ampere, Ada and Hopper: the GPU types this worker is priced for.
export TORCH_CUDA_ARCH_LIST="${TORCH_CUDA_ARCH_LIST:-8.0;8.6;8.9;9.0}"
python -m pip install --no-cache-dir -r "$HERE/requirements.txt"
if [ ! -d "$CODE/.git" ]; then
  git clone --filter=blob:none https://github.com/Tencent-Hunyuan/Hunyuan3D-2.git "$CODE"
fi
git -C "$CODE" fetch --depth 1 origin "$REV"
git -C "$CODE" checkout --detach "$REV"
python -m pip install --no-cache-dir --no-deps -e "$CODE"
(cd "$CODE/hy3dgen/texgen/custom_rasterizer" && python -m pip install --no-cache-dir --no-build-isolation .)
(cd "$CODE/hy3dgen/texgen/differentiable_renderer" && python -m pip install --no-cache-dir --no-build-isolation .)
# TripoSG (MIT) is used from its folder (it has no package metadata). diso builds against the
# installed PyTorch, so no build isolation.
if [ ! -d "$TRIPOSG/.git" ]; then
  git clone --filter=blob:none https://github.com/VAST-AI-Research/TripoSG.git "$TRIPOSG"
fi
git -C "$TRIPOSG" fetch --depth 1 origin "$TRIPOSG_REV"
git -C "$TRIPOSG" checkout --detach "$TRIPOSG_REV"
python -m pip install --no-cache-dir --no-build-isolation diso==0.1.4
# torch first: the CUDA parts link against its libraries.
python -c "import torch, custom_rasterizer; from hy3dgen.texgen import Hunyuan3DPaintPipeline" && echo "install: hunyuan ok"
(cd "$TRIPOSG" && python -c "import torch, diso; from triposg.pipelines.pipeline_triposg import TripoSGPipeline") && echo "install: ok"

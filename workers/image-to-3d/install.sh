#!/usr/bin/env bash
# Installs Hunyuan3D-2 at a pinned revision and builds its two CUDA parts. Used by the
# Dockerfile (image build) and by start.sh (a Pod started from the plain RunPod PyTorch image).
# Usage: install.sh <directory for the Hunyuan3D-2 code>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CODE="$1"
REV="${CHARM_HUNYUAN_REV:-f8db63096c8282cb27354314d896feba5ba6ff8a}"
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
# torch first: the CUDA parts link against its libraries.
python -c "import torch, custom_rasterizer; from hy3dgen.texgen import Hunyuan3DPaintPipeline" && echo "install: ok"

#!/usr/bin/env bash
# Direct3D-V3 1.1 (DreamTech, MIT) and VecShape (MIT plus Tencent's FlashVDM notice) on top of the
# restored TRELLIS.2 environment, which already has PyTorch 2.6 (CUDA 12.4), FlashAttention 2.7.3
# and a transformers with DINOv3: building FlashAttention again would take most of an hour.
# Run after trellis2-restore.sh. HF_TOKEN from an account let into DINOv3, for the download only.
source "$(dirname "$0")/common.sh"
D3_REV=9429fd8
. "$CMP/venv-trellis2/bin/activate"
cd "$CMP"
[ -d Direct3D-V3 ] || git clone -q https://github.com/DreamTechAI/Direct3D-V3.git
git -C Direct3D-V3 checkout -q "$D3_REV"
# transformers 5 calls DINOv3's position embedding rotary_emb; Direct3D-V3 was written for rope_embeddings.
sed -i 's/positions = backbone.rope_embeddings(image)/positions = backbone.rope_embeddings(image) if hasattr(backbone, "rope_embeddings") else backbone.rotary_emb(image)/' \
  Direct3D-V3/direct3d/models/image_encoder.py
[ -d VecShape ] || git clone -q https://github.com/DreamTechAI/VecShape.git
log "packages"
pip install -q "transformers>=4.57" "diffusers>=0.41.0" "accelerate>=0.26" pyfqmr "scikit-image>=0.22,<0.27" einops safetensors
pip install -q --no-deps -e VecShape
log "extensions"
pip install -q --no-build-isolation ./Direct3D-V3/third_party/voxelization ./Direct3D-V3/third_party/fill_holes
log "weights"
python - <<'PY'
from huggingface_hub import snapshot_download
for repo in ("wushuang98/Direct3D-V3-1.1", "wushuang98/VecShape", "ZhengPeng7/BiRefNet"):
    print(repo, snapshot_download(repo))
PY
python -c "import json,huggingface_hub as h; p=h.hf_hub_download('wushuang98/Direct3D-V3-1.1','config.json'); print(open(p).read())"
python -c "import torch, flash_attn, cudavoxelize, vecshape; print('direct3d install: ok', torch.__version__)"

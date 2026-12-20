#!/usr/bin/env bash
# TRELLIS.2-4B (Microsoft). Own venv with PyTorch 2.6.0 + CUDA 12.4 as upstream. The weights need
# Meta's gated DINOv3 encoder: the run needs HF_TOKEN from an account Meta has approved.
# nvdiffrast is NVIDIA's non-commercial licence: comparison only.
source "$(dirname "$0")/common.sh"
REV=75fbf0183001ed9876c8dbb35de6b68552ee08bd
cd "$CMP"
[ -d TRELLIS.2 ] || git clone -q --recursive https://github.com/microsoft/TRELLIS.2.git
git -C TRELLIS.2 checkout -q $REV
python -m venv venv-trellis2
. venv-trellis2/bin/activate
pip install -q --upgrade pip wheel setuptools
pip install -q torch==2.6.0 torchvision==0.21.0 --index-url https://download.pytorch.org/whl/cu124
pip install -q imageio imageio-ffmpeg tqdm easydict opencv-python-headless ninja trimesh "transformers>=4.56" pandas lpips zstandard kornia timm pillow
pip install -q git+https://github.com/EasternJournalist/utils3d.git@9a4eb15e4021b67b12c460c7057d642626897ec8
pip install -q psutil packaging
pip install -q --no-build-isolation flash-attn==2.7.3
X=$CMP/ext; mkdir -p $X
[ -d $X/nvdiffrast ] || git clone -q -b v0.4.0 https://github.com/NVlabs/nvdiffrast.git $X/nvdiffrast
pip install -q --no-build-isolation $X/nvdiffrast
[ -d $X/nvdiffrec ] || git clone -q -b renderutils https://github.com/JeffreyXiang/nvdiffrec.git $X/nvdiffrec
pip install -q --no-build-isolation $X/nvdiffrec
[ -d $X/CuMesh ] || git clone -q --recursive https://github.com/JeffreyXiang/CuMesh.git $X/CuMesh
pip install -q --no-build-isolation $X/CuMesh
[ -d $X/FlexGEMM ] || git clone -q --recursive https://github.com/JeffreyXiang/FlexGEMM.git $X/FlexGEMM
pip install -q --no-build-isolation $X/FlexGEMM
rm -rf $X/o-voxel && cp -r TRELLIS.2/o-voxel $X/o-voxel
pip install -q --no-build-isolation $X/o-voxel
python -c "import torch, flash_attn, nvdiffrast.torch, cumesh, flex_gemm, o_voxel; print('trellis2 install: ok', torch.__version__)"

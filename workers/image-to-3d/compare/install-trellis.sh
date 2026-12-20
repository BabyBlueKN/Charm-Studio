#!/usr/bin/env bash
# TRELLIS (Microsoft, v1, TRELLIS-image-large). Uses the image's PyTorch 2.4.1 + CUDA 12.4 through
# a venv with system packages. nvdiffrast and the Gaussian rasteriser are NVIDIA / Inria
# non-commercial research licences: comparison only.
source "$(dirname "$0")/common.sh"
REV=193e0502b5cb3eb5997ec457d5340e95d09b158e
apt-get install -y -q libegl1 libgl1 libusb-1.0-0 > /dev/null  # open3d needs them
cd "$CMP"
[ -d TRELLIS ] || git clone -q --recurse-submodules https://github.com/microsoft/TRELLIS.git
git -C TRELLIS checkout -q $REV
python -m venv --system-site-packages venv-trellis
. venv-trellis/bin/activate
pip install -q --upgrade pip wheel
pip install -q pillow imageio imageio-ffmpeg tqdm easydict opencv-python-headless scipy ninja rembg onnxruntime trimesh open3d xatlas pyvista pymeshfix igraph "transformers==4.48.3" "numpy<2"
pip install -q git+https://github.com/EasternJournalist/utils3d.git@9a4eb15e4021b67b12c460c7057d642626897ec8
pip install -q xformers==0.0.28.post1 --index-url https://download.pytorch.org/whl/cu124
pip install -q spconv-cu120
pip install -q kaolin==0.17.0 -f https://nvidia-kaolin.s3.us-east-2.amazonaws.com/torch-2.4.0_cu121.html
pip install -q --no-build-isolation git+https://github.com/NVlabs/nvdiffrast.git@729261dc64c4241ea36efda84fbf532cc8b425b8
[ -d mip-splatting ] || git clone -q https://github.com/autonomousvision/mip-splatting.git
pip install -q --no-build-isolation mip-splatting/submodules/diff-gaussian-rasterization/
python -c "import torch, xformers, spconv, kaolin, nvdiffrast.torch, diff_gaussian_rasterization; print('trellis install: ok', torch.__version__)"

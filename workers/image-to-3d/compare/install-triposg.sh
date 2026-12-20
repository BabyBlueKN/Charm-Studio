#!/usr/bin/env bash
# TripoSG (VAST, MIT): shape only. Painted afterwards by Hunyuan3D-2's full paint model (paint_hunyuan2.py).
source "$(dirname "$0")/common.sh"
REV=fc5c40990181e2a756c4e0b1c2f4d6b5202faf8c
cd "$CMP"
[ -d TripoSG ] || git clone -q https://github.com/VAST-AI-Research/TripoSG.git
git -C TripoSG checkout -q $REV
python -m venv --system-site-packages venv-triposg
. venv-triposg/bin/activate
pip install -q --upgrade pip wheel
sed -e 's/^numpy==.*/numpy<2/' -e '/^diso/d' TripoSG/requirements.txt > req-triposg.txt
pip install -q -r req-triposg.txt "diffusers==0.32.2" "transformers==4.48.3" "huggingface_hub==0.28.1"
pip install -q --no-build-isolation diso  # builds against the installed PyTorch
python -c "import torch, diso; print('triposg install: ok', torch.__version__)"

# Shared settings for the comparison installs. Sourced, not run.
set -euo pipefail
ROOT=/workspace/charm-image-to-3d
CMP=$ROOT/compare
export HF_HOME=$ROOT/hf
export PIP_CACHE_DIR=/root/.cache/pip   # container disk, not the volume
export TORCH_CUDA_ARCH_LIST="8.0;8.6;8.9;9.0"
mkdir -p "$CMP"
log() { echo "[$(date -u +%T)] $*"; }

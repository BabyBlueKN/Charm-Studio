#!/usr/bin/env bash
# Builds TRELLIS.2 once and saves it as one archive on the owner's RunPod global volume, so later
# Pods unpack it (trellis2-restore.sh) instead of installing for 35 minutes.
# Usage: trellis2-pack.sh <picture in the box>   (HF_TOKEN from an account let into DINOv3, for this build only)
# The archive holds code and weights under NVIDIA's, Meta's and Microsoft's licences: it stays private
# to the owner's account and is never published.
source "$(dirname "$0")/common.sh"
HERE=$(cd "$(dirname "$0")" && pwd)
GV=${CHARM_GLOBAL:-/gv}
BOX=${CHARM_BOX:-$ROOT/box}
: "${HF_TOKEN:?set HF_TOKEN for the DINOv3 download}"
export U2NET_HOME=$ROOT/u2net
log "install"; bash "$HERE/install-trellis2.sh"
. "$CMP/venv-trellis2/bin/activate"
pip install -q "rembg==2.0.62" onnxruntime   # cutout.py inside this venv (u2net, MIT)
log "weights"
python - <<'PY'
from huggingface_hub import snapshot_download
for repo in ("microsoft/TRELLIS.2-4B", "facebook/dinov3-vitl16-pretrain-lvd1689m"):
    print(repo, snapshot_download(repo))
PY
log "test run"
CHARM_OFFLINE=0 bash "$HERE/trellis2-run.sh" "$1"  # online once, so any file TRELLIS.2 fetches at load is cached
log "pack"
command -v zstd > /dev/null || { apt-get update -q > /dev/null && apt-get install -y -q zstd > /dev/null; }
unset HF_TOKEN
rm -rf "$HF_HOME/token" "$HF_HOME/stored_tokens"
NAME=trellis2-$(git -C "$CMP/TRELLIS.2" rev-parse --short HEAD).tar.zst
mkdir -p "$GV"
tar -C "$ROOT" -I "zstd -T0 -3" -cf "/root/$NAME" compare/venv-trellis2 compare/TRELLIS.2 hf u2net
cp "/root/$NAME" "$GV/$NAME"
ls -l "$GV/$NAME"; sha256sum "/root/$NAME" | cut -c1-64 > "$GV/$NAME.sha256"
log "packed: $NAME"

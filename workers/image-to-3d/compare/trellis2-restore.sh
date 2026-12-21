#!/usr/bin/env bash
# Unpacks the TRELLIS.2 archive that trellis2-pack.sh saved on the global volume.
source "$(dirname "$0")/common.sh"
GV=${CHARM_GLOBAL:-/gv}
command -v zstd > /dev/null || { apt-get update -q > /dev/null && apt-get install -y -q zstd > /dev/null; }
A=$(ls "$GV"/trellis2-*.tar.zst | tail -1)
log "copy $A"; cp "$A" /root/t2.tar.zst
[ ! -f "$A.sha256" ] || [ "$(sha256sum /root/t2.tar.zst | cut -c1-64)" = "$(cat "$A.sha256")" ] || { log "checksum mismatch"; exit 1; }
log "unpack"; tar -C "$ROOT" -I zstd -xf /root/t2.tar.zst && rm /root/t2.tar.zst
"$CMP/venv-trellis2/bin/python" -c "import torch, flash_attn, nvdiffrast.torch, cumesh, flex_gemm, o_voxel; print('restored', torch.__version__)"
log "restored"

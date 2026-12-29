#!/usr/bin/env bash
# Pod start command (plain runpod/pytorch image, no image build needed):
#   bash -c "curl -fsSL https://raw.githubusercontent.com/BabyBlueKN/Charm-Studio/<commit>/workers/image-to-3d/start.sh | CHARM_REV=<commit> bash"
# Fetches this folder at the same commit, installs into /workspace, downloads the weights there, then
# runs the gateway on port 8000. /workspace is on the Pod's own disk, which costs nothing once it stops.
set -euo pipefail
# A failed fetch, install or start would otherwise exit before the gateway's idle watcher exists,
# and RunPod would restart the container in a loop, billing all the while: remove the Pod instead.
# (After `exec python server.py` this script is gone; the gateway then removes or stops itself.)
remove_pod_on_failure() {
  local code=$?
  [ "$code" -eq 0 ] && return
  echo "start: failed ($code); removing this Pod" >&2
  if [ -n "${RUNPOD_POD_ID:-}" ] && command -v runpodctl >/dev/null; then
    for _ in 1 2 3 4 5; do
      runpodctl remove pod "$RUNPOD_POD_ID" && return
      sleep 30
    done
  fi
  echo "start: could not remove the Pod; delete it in RunPod" >&2
}
trap remove_pod_on_failure EXIT
: "${CHARM_REV:?set CHARM_REV to the Charm Studio commit}"
: "${CHARM_GATEWAY_KEY_SHA256:?set CHARM_GATEWAY_KEY_SHA256}"
ROOT="${CHARM_ROOT:-/workspace/charm-image-to-3d}"
APP="$ROOT/app-$CHARM_REV"
mkdir -p "$APP" "$ROOT/hf" "$ROOT/u2net"
export HF_HOME="$ROOT/hf" U2NET_HOME="$ROOT/u2net" PYTHONUNBUFFERED=1
for f in pipeline.py project.py server.py handler.py install.sh requirements.txt; do
  curl -fsSL "https://raw.githubusercontent.com/BabyBlueKN/Charm-Studio/$CHARM_REV/workers/image-to-3d/$f" -o "$APP/$f"
done
if [ -n "${CHARM_BOX:-}" ]; then  # the model comparison scripts, only when comparing
  mkdir -p "$APP/compare"
  for f in common.sh run-all.sh install-hunyuan21.sh run_hunyuan21.py install-trellis2.sh run_trellis2.py \
           install-trellis.sh run_trellis.py install-triposg.sh run_triposg.py paint_hunyuan2.py cutout.py convert_dinov3.py \
           trellis2-pack.sh trellis2-restore.sh trellis2-run.sh install-direct3d.sh run_direct3d.py; do
    curl -fsSL "https://raw.githubusercontent.com/BabyBlueKN/Charm-Studio/$CHARM_REV/workers/image-to-3d/compare/$f" -o "$APP/compare/$f"
  done
fi
if [ "${CHARM_GATEWAY_ONLY:-0}" = 1 ]; then  # TRELLIS.2 from the global volume: no worker install
  cd "$APP"; echo "start: gateway only"; exec python server.py
fi
if [ ! -x "$ROOT/venv/bin/python" ]; then
  python -m venv --system-site-packages "$ROOT/venv"
fi
. "$ROOT/venv/bin/activate"
STAMP="$ROOT/installed-$(sha256sum "$APP/requirements.txt" "$APP/install.sh" | sha256sum | cut -c1-16)"
if [ ! -f "$STAMP" ]; then
  echo "start: installing (first start only)"
  bash "$APP/install.sh" "$ROOT/Hunyuan3D-2" "$ROOT/TripoSG"
  python -m pip freeze > "$ROOT/requirements.lock"
  touch "$STAMP"
fi
export CHARM_TRIPOSG_CODE="$ROOT/TripoSG"
cd "$APP"
echo "start: gateway"
exec python server.py

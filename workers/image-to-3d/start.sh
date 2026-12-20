#!/usr/bin/env bash
# Pod start command (plain runpod/pytorch image, no image build needed):
#   bash -c "curl -fsSL https://raw.githubusercontent.com/BabyBlueKN/Charm-Studio/<commit>/workers/image-to-3d/start.sh | CHARM_REV=<commit> bash"
# Fetches this folder at the same commit, installs once into /workspace (kept while the Pod is
# stopped), downloads the weights there, then runs the gateway on port 8000.
set -euo pipefail
: "${CHARM_REV:?set CHARM_REV to the Charm Studio commit}"
: "${CHARM_GATEWAY_TOKEN:?set CHARM_GATEWAY_TOKEN}"
ROOT="${CHARM_ROOT:-/workspace/charm-image-to-3d}"
APP="$ROOT/app-$CHARM_REV"
mkdir -p "$APP" "$ROOT/hf" "$ROOT/u2net"
export HF_HOME="$ROOT/hf" U2NET_HOME="$ROOT/u2net" PYTHONUNBUFFERED=1
for f in pipeline.py server.py handler.py install.sh requirements.txt; do
  curl -fsSL "https://raw.githubusercontent.com/BabyBlueKN/Charm-Studio/$CHARM_REV/workers/image-to-3d/$f" -o "$APP/$f"
done
if [ ! -x "$ROOT/venv/bin/python" ]; then
  python -m venv --system-site-packages "$ROOT/venv"
fi
. "$ROOT/venv/bin/activate"
STAMP="$ROOT/installed-$(sha256sum "$APP/requirements.txt" "$APP/install.sh" | sha256sum | cut -c1-16)"
if [ ! -f "$STAMP" ]; then
  echo "start: installing (first start only)"
  bash "$APP/install.sh" "$ROOT/Hunyuan3D-2"
  python -m pip freeze > "$ROOT/requirements.lock"
  touch "$STAMP"
fi
cd "$APP"
echo "start: gateway"
exec python server.py

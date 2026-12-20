#!/usr/bin/env bash
# Installs and runs every model in turn on $1 (a picture in the box). Logs to $CMP/run-all.log;
# results go to the box as <model>.glb and <model>.json. Started detached by Claude via exec-pod.
source "$(dirname "$0")/common.sh"
HERE=$(cd "$(dirname "$0")" && pwd)
BOX=${CHARM_BOX:-$ROOT/box}
PIC=$BOX/$1
step() {  # name, install script, command...
  local name=$1 install=$2; shift 2
  log "$name: install"
  if bash "$HERE/$install" > "$CMP/$name-install.log" 2>&1; then
    log "$name: run"
    if "$@" > "$CMP/$name-run.log" 2>&1; then tail -1 "$CMP/$name-run.log" > "$BOX/$name.json"; log "$name: done"
    else log "$name: run failed"; tail -5 "$CMP/$name-run.log"; fi
  else log "$name: install failed"; tail -8 "$CMP/$name-install.log"; fi
}
step hunyuan21 install-hunyuan21.sh "$CMP/venv-h21/bin/python" "$HERE/run_hunyuan21.py" "$PIC" "$BOX/hunyuan21.glb"
# TRELLIS.2 installs always; it runs only with HF_TOKEN (Meta's gated DINOv3 encoder).
if [ -n "${HF_TOKEN:-}" ]; then
  "$ROOT/venv/bin/python" "$HERE/cutout.py" "$PIC" "$CMP/cutout.png"  # TRELLIS.2's own remover is non-commercial
  step trellis2 install-trellis2.sh "$CMP/venv-trellis2/bin/python" "$HERE/run_trellis2.py" "$CMP/cutout.png" "$BOX/trellis2.glb"
else
  log "trellis2: install (no HF_TOKEN, so no run)"
  bash "$HERE/install-trellis2.sh" > "$CMP/trellis2-install.log" 2>&1 && log "trellis2: installed" || { log "trellis2: install failed"; tail -8 "$CMP/trellis2-install.log"; }
fi
PATH="$CMP/venv-trellis/bin:$PATH" step trellis install-trellis.sh "$CMP/venv-trellis/bin/python" "$HERE/run_trellis.py" "$PIC" "$BOX/trellis.glb"
step triposg install-triposg.sh "$CMP/venv-triposg/bin/python" "$HERE/run_triposg.py" "$PIC" "$CMP/triposg-shape.glb"
if [ -f "$CMP/triposg-shape.glb" ]; then
  log "triposg+paint: run"
  if "$ROOT/venv/bin/python" "$HERE/paint_hunyuan2.py" "$PIC" "$CMP/triposg-shape.glb" "$BOX/triposg-painted.glb" > "$CMP/paint-run.log" 2>&1; then
    tail -1 "$CMP/paint-run.log" > "$BOX/triposg-painted.json"; log "triposg+paint: done"
  else log "triposg+paint: failed"; tail -5 "$CMP/paint-run.log"; fi
fi
log "all: finished"

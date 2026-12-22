#!/usr/bin/env bash
# One TRELLIS.2 run on <picture in the box>: cut out with rembg, then TRELLIS.2 offline from the
# saved weights. Writes trellis2.glb and trellis2.json to the box.
source "$(dirname "$0")/common.sh"
HERE=$(cd "$(dirname "$0")" && pwd)
BOX=${CHARM_BOX:-$ROOT/box}
export U2NET_HOME=$ROOT/u2net
[ "${CHARM_OFFLINE:-1}" = 0 ] || export HF_HUB_OFFLINE=1
PY=$CMP/venv-trellis2/bin/python
$PY "$HERE/cutout.py" "$BOX/$1" "$CMP/cutout.png"
$PY "$HERE/run_trellis2.py" "$CMP/cutout.png" "$BOX/trellis2.glb" | tee "$CMP/trellis2-run.log" | tail -1 > "$BOX/trellis2.json"
cat "$BOX/trellis2.json"

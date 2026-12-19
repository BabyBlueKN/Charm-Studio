"""Rebuild the printed shape from Bambu Studio G-code: one polygon set per layer, from each extrusion's
path and line width. Shows which steps the slicer really makes, before any print.
Needs shapely (tools/validate/requirements.txt). It models line positions and widths only: no sag,
shrinkage, over-extrusion or elephant's foot."""
import math, re

from shapely.geometry import LineString
from shapely.ops import unary_union


def layers(path):
    """[(z_bottom, z_top, polygons)] for everything extruded on the plate, skipping purge and wipe lines."""
    x = y = 0.0
    z = h = None
    width, feature, out, cur, started = 0.42, "", [], [], False
    word = re.compile(r"([A-Z])(-?\d*\.?\d+)")

    def close():
        if cur and z is not None:
            out.append((round(z - h, 3), round(z, 3), unary_union(cur)))

    for line in open(path, encoding="utf-8", errors="ignore"):
        if line.startswith(";"):
            s = line[1:].strip()
            if s.startswith("CHANGE_LAYER"):
                close(); cur = []; started = True
            elif s.startswith("Z_HEIGHT:"): z = float(s[9:])
            elif s.startswith("LAYER_HEIGHT:") and not cur: h = float(s[13:])
            elif s.startswith("LINE_WIDTH:"): width = float(s[11:])
            elif s.startswith("FEATURE:"): feature = s[8:].strip()
            elif s.startswith("EXECUTABLE_BLOCK_END") or s.startswith("filament end"): break
            continue
        if not re.match(r"G[0123] ", line): continue
        w = {k: float(v) for k, v in word.findall(line.split(";")[0])}
        nx, ny = w.get("X", x), w.get("Y", y)
        if started and w.get("E", 0) > 0 and (nx, ny) != (x, y) and feature not in ("Custom", "Ironing", "Flush"):
            if w["G"] in (2, 3) and ("I" in w or "J" in w):
                cx, cy = x + w.get("I", 0), y + w.get("J", 0)
                r, a0, a1 = math.hypot(x - cx, y - cy), math.atan2(y - cy, x - cx), math.atan2(ny - cy, nx - cx)
                if w["G"] == 3 and a1 <= a0: a1 += 2*math.pi
                if w["G"] == 2 and a1 >= a0: a1 -= 2*math.pi
                n = max(2, int(abs(a1 - a0)/0.1) + 2)
                pts = [(cx + r*math.cos(a0 + (a1 - a0)*k/n), cy + r*math.sin(a0 + (a1 - a0)*k/n)) for k in range(n + 1)]
            else:
                pts = [(x, y), (nx, ny)]
            cur.append(LineString(pts).buffer(width/2, quad_segs=4))
        x, y = nx, ny
    close()
    return out

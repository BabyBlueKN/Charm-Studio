"""Independent check of Bambu Studio projects exported by Charm Studio (Phase 7).

tools/bambu/check-export.ts exports projects exactly as the app does, has the installed Bambu
Studio load them, slice every plate and save them again. This script, written separately from the
exporter, reads both files with its own 3MF and XML parsing and checks that Bambu Studio kept
what we wrote: objects and their exact positions, filaments, per-object settings, height ranges,
plates, and the project configuration; and that the sliced G-code has layers on the feature heights.

    python -I tools/validate/bambu_export.py tools/bambu/out/export.json
"""
from __future__ import annotations

import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
NS = {"m": "http://schemas.microsoft.com/3dmanufacturing/core/2015/02"}
PNS = "{http://schemas.microsoft.com/3dmanufacturing/production/2015/06}"
results: list[tuple[str, str, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append(("passed" if ok else "failed", name, detail))


def norm(v) -> str:
    """Bambu's formatting differences removed: "0.5x0.5" = "0.5,0.5", "100" = "100%", "1.0" = "1",
    lists and comma-joined strings alike; numbers rounded to 6 significant digits (as Bambu saves)."""
    vals = v if isinstance(v, list) else [v]
    items: list[str] = []
    for x in vals:
        s = str(x).strip()
        if re.fullmatch(r"[-\d.%]+(x[-\d.%]+)*", s):
            s = s.replace("x", ",")
        items.extend(s.split(",") if re.fullmatch(r"[-\d.%,\s]+", s) else [s])
    out = []
    for y in items:
        y = y.strip().rstrip("%")
        try:
            out.append(f"{float(y):.6g}")
        except ValueError:
            out.append(y)
    return "|".join(out)


def matrix(s: str | None):
    if not s:
        return [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
    return [float(x) for x in s.split()]


def apply(m, p):
    x, y, z = p
    return (m[0] * x + m[3] * y + m[6] * z + m[9], m[1] * x + m[4] * y + m[7] * z + m[10], m[2] * x + m[5] * y + m[8] * z + m[11])


def compose(a, b):
    """a after b (3MF row-vector 3x4 matrices)."""
    def full(m):
        return [[m[0], m[1], m[2], 0], [m[3], m[4], m[5], 0], [m[6], m[7], m[8], 0], [m[9], m[10], m[11], 1]]
    A, B = full(a), full(b)
    C = [[sum(B[i][k] * A[k][j] for k in range(4)) for j in range(4)] for i in range(4)]
    return [C[0][0], C[0][1], C[0][2], C[1][0], C[1][1], C[1][2], C[2][0], C[2][1], C[2][2], C[3][0], C[3][1], C[3][2]]


class Project:
    def __init__(self, path: Path):
        self.z = zipfile.ZipFile(path)
        self.names = self.z.namelist()
        self.settings = json.loads(self.z.read("Metadata/project_settings.config"))
        self.model_settings = ET.fromstring(self.z.read("Metadata/model_settings.config"))
        self.ranges = ET.fromstring(self.z.read("Metadata/layer_config_ranges.xml")) if "Metadata/layer_config_ranges.xml" in self.names else None
        self.objects = self._objects()

    def _mesh(self, part: str, oid: str):
        root = ET.fromstring(self.z.read(part.lstrip("/")))
        for o in root.iterfind(".//m:object", NS):
            if o.get("id") == oid:
                verts = [(float(v.get("x")), float(v.get("y")), float(v.get("z"))) for v in o.iterfind(".//m:vertex", NS)]
                tris = len(list(o.iterfind(".//m:triangle", NS)))
                return verts, tris
        raise KeyError(f"{part}#{oid}")

    def _objects(self):
        main = ET.fromstring(self.z.read("3D/3dmodel.model"))
        res = {o.get("id"): o for o in main.iterfind(".//m:resources/m:object", NS)}
        out = {}
        for item in main.iterfind(".//m:build/m:item", NS):
            oid = item.get("objectid")
            t_item = matrix(item.get("transform"))
            lo, hi, tris = [1e18] * 3, [-1e18] * 3, 0
            for comp in res[oid].iterfind(".//m:component", NS):
                verts, n = self._mesh(comp.get(PNS + "path"), comp.get("objectid"))
                m = compose(t_item, matrix(comp.get("transform")))
                tris += n
                for v in verts:
                    p = apply(m, v)
                    lo = [min(a, b) for a, b in zip(lo, p)]
                    hi = [max(a, b) for a, b in zip(hi, p)]
            out[oid] = {"bbox": (lo, hi), "triangles": tris}
        # Names, extruders and settings from model_settings.config.
        for o in self.model_settings.iterfind("object"):
            meta = {m.get("key"): m.get("value") for m in o.findall("metadata") if m.get("key")}
            if o.get("id") in out:
                out[o.get("id")].update(name=meta.pop("name", ""), extruder=meta.pop("extruder", "1"), settings=meta)
        return out

    def by_name(self):
        return {o["name"]: o for o in self.objects.values()}

    def plates(self):
        id2name = {k: v["name"] for k, v in self.objects.items()}
        out = []
        for pl in self.model_settings.iterfind("plate"):
            meta = {m.get("key"): m.get("value") for m in pl.findall("metadata")}
            members = []
            for inst in pl.iterfind("model_instance"):
                im = {m.get("key"): m.get("value") for m in inst.findall("metadata")}
                members.append(id2name.get(im.get("object_id"), "?"))
            out.append((meta.get("plater_name", ""), sorted(members)))
        return out

    def height_ranges(self):
        if self.ranges is None:
            return {}
        order = list(self.objects.keys())  # file order = 1-based index
        out = {}
        for o in self.ranges.iterfind("object"):
            idx = int(o.get("id")) - 1
            name = self.objects[order[idx]]["name"] if idx < len(order) else "?"
            out[name] = [(round(float(r.get("min_z")), 6), round(float(r.get("max_z")), 6), {opt.get("opt_key"): norm(opt.text or "") for opt in r.iterfind("option")}) for r in o.iterfind("range")]
        return out


# Keys Bambu Studio sets itself when it opens or saves a project (not settings we choose).
STUDIO_OWNED = {"version", "inherits_group", "different_settings_to_system", "name", "from", "filament_map", "curr_bed_type"}

cases = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))["cases"]
for c in cases:
    label = f"{c['label']} {c['strategy']}"
    web, studio = Project(Path(c["web"])), Project(Path(c["studio"]))
    w, s = web.by_name(), studio.by_name()
    check(f"{label}: objects", sorted(w) == sorted(s), f"{sorted(w)} vs {sorted(s)}")
    worst = 0.0
    for n, o in w.items():
        if n not in s:
            continue
        for a, b in zip(o["bbox"][0] + o["bbox"][1], s[n]["bbox"][0] + s[n]["bbox"][1]):
            worst = max(worst, abs(a - b))
    check(f"{label}: positions and sizes kept (±0.01 mm)", worst <= 0.01, f"largest difference {worst:.5f} mm")
    check(f"{label}: triangles kept", all(o["triangles"] == s.get(n, {}).get("triangles") for n, o in w.items()), ", ".join(f"{n} {o['triangles']}" for n, o in w.items()))
    check(f"{label}: filament per object kept", all(o["extruder"] == s.get(n, {}).get("extruder") for n, o in w.items()), ", ".join(f"{n}: {o['extruder']}" for n, o in w.items()))
    lost = [f"{n}.{k}" for n, o in w.items() for k, v in o["settings"].items() if norm(s.get(n, {}).get("settings", {}).get(k, "<missing>")) != norm(v)]
    check(f"{label}: per-object settings kept", not lost, f"{sum(len(o['settings']) for o in w.values())} settings" + (f"; changed: {lost[:6]}" if lost else ""))
    check(f"{label}: plates kept", web.plates() == studio.plates(), str(studio.plates()))
    hw, hs = web.height_ranges(), studio.height_ranges()
    check(f"{label}: height ranges kept", hw == hs, f"{sum(len(v) for v in hw.values())} ranges" + ("" if hw == hs else f"; Bambu: {hs}"))
    unknown = sorted(k for k in web.settings if k not in studio.settings and k not in STUDIO_OWNED)
    changed = [k for k, v in web.settings.items() if k not in STUDIO_OWNED and k in studio.settings and norm(studio.settings[k]) != norm(v)]
    check(f"{label}: project settings kept", not changed, f"{len(web.settings) - len(unknown)} keys" + (f"; changed: {changed[:8]}" if changed else ""))
    # Keys from Bambu's preset files that this Bambu Studio version does not use (it drops them on save).
    results.append(("info", f"{label}: preset keys Bambu Studio ignores", ", ".join(unknown)))
    for k in ("printer_settings_id", "print_settings_id", "filament_settings_id", "filament_colour"):
        check(f"{label}: {k}", norm(studio.settings.get(k)) == norm(web.settings.get(k)), str(studio.settings.get(k)))
    # Sliced G-code: both plates exist; on the stamp's plate, layers end on the feature heights.
    d = Path(c["dir"])
    gcodes = sorted(d.glob("plate_*.gcode"))
    check(f"{label}: every plate sliced", len(gcodes) == len(web.plates()), f"{len(gcodes)} G-code files")
    st = c.get("stamp")
    if st and gcodes:
        zs = [float(m) for m in re.findall(r"^; Z_HEIGHT: ([\d.]+)", gcodes[0].read_text(encoding="utf-8", errors="replace"), re.M)]
        want = [st["recess"], st["backing"], st["top"]]
        hit = [any(abs(z - t) < 0.0015 for z in zs) for t in want]
        if c["strategy"] == "intelligent":
            check(f"{label}: layers end on {want} mm", all(hit), f"{len(zs)} layers")
        else:
            check(f"{label}: stamp top {st['top']} mm reached", any(abs(z - st['top']) < 0.0015 for z in zs) or max(zs, default=0) >= st["top"] - 0.1, f"top layer {max(zs, default=0)}")

w = max(len(n) for _, n, _ in results)
for status, name, detail in results:
    print(f"{status:<10} {name:<{w}}  {detail}")
failed = sum(1 for r in results if r[0] == "failed")
passed = sum(1 for r in results if r[0] == "passed")
print(f"bambu export: {passed} passed, {failed} failed")
sys.exit(1 if failed else 0)

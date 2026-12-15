"""Independent check of packages/catalog/data/bambu.json against an installed Bambu Studio.

Written separately from tools/catalog/extract-bambu.ts (own profile resolver, own reading of
each file) so a mistake in the extractor shows up as a mismatch here.

    python -I tools/validate/catalog.py packages/catalog/data/bambu.json [--studio DIR]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

results: list[tuple[str, str, str]] = []


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append(("passed" if ok else "failed", name, detail))


class Profiles:
    """Bambu Studio profile folder: name -> raw dict, with inheritance and includes."""

    def __init__(self, folder: Path):
        self.raw: dict[str, dict] = {}
        for f in folder.rglob("*.json"):
            d = json.loads(f.read_text(encoding="utf-8"))
            if "name" not in d:
                continue  # a data file, such as the colour list
            self.raw[d.get("name", f.stem)] = d
        self.cache: dict[str, dict] = {}

    def get(self, name: str) -> dict:
        if name in self.cache:
            return self.cache[name]
        own = self.raw[name]
        merged = dict(own)
        parents = list(own.get("include", []))
        if own.get("inherits"):
            parents.append(own["inherits"])
        for p in parents:
            for k, v in self.get(p).items():
                merged.setdefault(k, v)
        self.cache[name] = merged
        return merged


def first(v):
    return v[0] if isinstance(v, list) else v


def fnum(v) -> float:
    return float(first(v))


def bbox(points) -> tuple[float, float, float, float]:
    if isinstance(points, str):
        points = points.split(",")
    xy = [tuple(float(c) for c in p.strip().split("x")) for p in points if p.strip()]
    xs, ys = [p[0] for p in xy], [p[1] for p in xy]
    return (min(xs), min(ys), max(xs), max(ys))


PLATES = {"coolPlate": "cool_plate_temp", "engineeringPlate": "eng_plate_temp", "smoothPei": "hot_plate_temp", "texturedPei": "textured_plate_temp"}


def plates(q: dict, r: dict) -> list[str]:
    """Differences in bed temperature per plate; 0 in the profile means the plate is not allowed."""
    return [f"{q['name']}: {k}" for k, key in PLATES.items() if (fnum(r.get(key, ["0"])) or None) != q["bedTempC"][k]]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("catalog")
    ap.add_argument("--studio", default="C:/Program Files/Bambu Studio/resources")
    a = ap.parse_args()
    studio = Path(a.studio)
    if not (studio / "profiles" / "BBL.json").exists():
        print(f"not_run    catalog check: Bambu Studio not found at {studio}")
        return 0
    cat = json.loads(Path(a.catalog).read_text(encoding="utf-8"))
    bbl = studio / "profiles" / "BBL"
    vendor = json.loads((studio / "profiles" / "BBL.json").read_text(encoding="utf-8"))
    machines = Profiles(bbl / "machine")
    filaments = Profiles(bbl / "filament")

    check("profile version", cat["source"]["profilesVersion"] == vendor["version"], f"{cat['source']['profilesVersion']} vs {vendor['version']}")

    # ---- printers
    presets_by_model: dict[str, list[str]] = {}
    for n, d in machines.raw.items():
        if d.get("instantiation") == "true":
            presets_by_model.setdefault(machines.get(n).get("printer_model", ""), []).append(n)
    listed = [m["name"] for m in vendor["machine_model_list"] if presets_by_model.get(m["name"])]
    check("printer list", sorted(p["name"] for p in cat["printers"]) == sorted(listed), f"{len(cat['printers'])} printers")
    rules = studio / "info" / "multi_nozzle_rules.json"
    multi = None
    try:
        models = json.loads(rules.read_text(encoding="utf-8"))["printer_models"]
        if not isinstance(models, dict):
            raise ValueError("Invalid printer_models")
        multi = models
    except (OSError, ValueError, KeyError, TypeError) as exc:
        check("mixed nozzle rules", False, f"{rules.name} unavailable ({exc}). Mixed nozzle compatibility unverified.")
    for p in cat["printers"]:
        names = sorted(presets_by_model.get(p["name"], []))
        ok = sorted(q["name"] for q in p["presets"]) == names
        problems = []
        for q in p["presets"]:
            if q["name"] not in machines.raw:
                problems.append(f"{q['name']} missing")
                continue
            d = machines.get(q["name"])
            if fnum(d["min_layer_height"]) != q["layerHeightMm"]["min"] or fnum(d["max_layer_height"]) != q["layerHeightMm"]["max"]:
                problems.append(f"{q['name']}: layer heights")
            if fnum(d["machine_max_speed_x"]) != q["maxSpeedMmS"]["x"]:
                problems.append(f"{q['name']}: max speed")
            diam = [float(x) for x in d["nozzle_diameter"]]
            if diam != q["extruderNozzlesMm"]:
                problems.append(f"{q['name']}: nozzle diameters {diam}")
            if len(set(diam)) > 1:
                problems.append(f"{q['name']}: mixed sizes in one preset")
        reference = next((q["name"] for q in p["presets"] if q["nozzleMm"] == 0.4), p["presets"][0]["name"])
        if reference not in machines.raw:
            check(f"printer {p['name']}", False, f"Reference preset missing ({reference})")
            continue
        ref = machines.get(reference)
        bed = bbox(ref["printable_area"])
        cbed = bbox([f"{x}x{y}" for x, y in p["bed"]["area"]])
        if bed != cbed or fnum(ref["printable_height"]) != p["bed"]["heightMm"]:
            problems.append(f"bed {bed} h{ref['printable_height']} vs {cbed} h{p['bed']['heightMm']}")
        if len(ref.get("extruder_type", ["x"])) != len(p["extruders"]):
            problems.append("extruder count")
        for i, area in enumerate(ref.get("extruder_printable_area", []) or []):
            if i >= len(p["extruders"]) or bbox(area) != bbox([f"{x}x{y}" for x, y in p["extruders"][i]["printableArea"]]):
                problems.append(f"extruder {i} area")
        if multi is not None and (p["name"] in multi) != p["mixedNozzleDiameters"]:
            problems.append("mixed nozzle flag")
        check(f"printer {p['name']}", ok and not problems, "; ".join(problems) or f"{len(names)} presets, bed {cbed[2] - cbed[0]:g}x{cbed[3] - cbed[1]:g}x{p['bed']['heightMm']:g}")

    # ---- filaments
    expected: dict[str, list[str]] = {}
    for n, d in filaments.raw.items():
        if d.get("instantiation") != "true" or not n.startswith("Bambu "):
            continue
        r = filaments.get(n)
        if not r.get("compatible_printers"):
            continue
        expected.setdefault(r["filament_id"], []).append(n)
    check("filament products", sorted(f["id"] for f in cat["filaments"]) == sorted(expected), f"{len(cat['filaments'])} products")
    colours = json.loads((bbl / "filament" / "filaments_color_codes.json").read_text(encoding="utf-8"))["data"]
    for f in cat["filaments"]:
        problems = []
        want = sorted(expected.get(f["id"], []))
        if sorted(q["name"] for q in f["presets"]) != want:
            problems.append("preset list")
        for q in f["presets"]:
            if q["name"] not in filaments.raw:
                problems.append(f"{q['name']} missing")
                continue
            r = filaments.get(q["name"])
            if r["compatible_printers"] != q["printerPresets"]:
                problems.append(f"{q['name']}: printers")
            if fnum(r["filament_max_volumetric_speed"]) != q["maxVolumetricSpeedMm3S"]:
                problems.append(f"{q['name']}: max flow")
            if fnum(r["nozzle_temperature"]) != q["nozzleTempC"]:
                problems.append(f"{q['name']}: nozzle temp")
            problems += plates(q, r)
        base = filaments.get(want[0]) if want else {}
        if base and (first(base.get("filament_is_support", ["0"])) == "1") != bool(f.get("support")):
            problems.append("support mark")
        if base and first(base["filament_type"]) != f["type"]:
            problems.append("material")
        if base and fnum(base["filament_density"]) != f["densityGcm3"]:
            problems.append("density")
        cs = [c for c in colours if c["fila_id"] == f["id"]]
        mine = {c["code"]: c for c in f["colours"]}
        if len(cs) != len(mine):
            problems.append(f"{len(mine)} colours vs {len(cs)}")
        for c in cs:
            m = mine.get(c["fila_color_code"])
            if not m or m["name"] != c["fila_color_name"]["en"] or m["hex"] != [h[:7].upper() for h in c["fila_color"]]:
                problems.append(f"colour {c['fila_color_code']}")
        check(f"filament {f['name']}", not problems, "; ".join(problems[:5]) or f"{len(f['presets'])} presets, {len(cs)} colours")

    # ---- general presets and the other vendors' presets in Bambu Studio
    for b in cat.get("bases", []):
        problems = []
        for q in b["presets"]:
            if q["name"] not in filaments.raw:
                problems.append(f"{q['name']} missing")
                continue
            r = filaments.get(q["name"])
            if r["compatible_printers"] != q["printerPresets"]:
                problems.append(f"{q['name']}: printers")
            if fnum(r["filament_max_volumetric_speed"]) != q["maxVolumetricSpeedMm3S"] or fnum(r["nozzle_temperature"]) != q["nozzleTempC"]:
                problems.append(f"{q['name']}: flow or nozzle temp")
            if first(r["filament_type"]) != b["type"]:
                problems.append(f"{q['name']}: material")
            problems += plates(q, r)
        check(f"base {b['family']}", not problems, "; ".join(problems[:5]) or f"{len(b['presets'])} presets")
    vendor_file = Path(a.catalog).with_name("vendors.json")
    if vendor_file.exists():
        v = json.loads(vendor_file.read_text(encoding="utf-8"))
        bases = {b["family"] for b in cat["bases"]} | {f["name"] for f in cat["filaments"]}
        machine_presets = {q["name"] for p in cat["printers"] for q in p["presets"]}
        bad = [m for m in v["machines"] if m not in machine_presets or m not in machines.raw]
        for p in v["products"]:
            used = [p.get("studio"), (p.get("named") or {}).get("base"), *(p.get("generic") or []), *(x["generic"] for x in p.get("library") or [])]
            bad += [f"{p['name']}: {u}" for u in used if u and u not in bases]
            bad += [f"{p['name']}: {x['base']}" for x in p.get("published") or [] if x["base"] not in filaments.raw]
        check("vendor filaments rest on real presets", not bad, "; ".join(bad[:5]) or f"{len(v['products'])} products")

    # ---- process presets
    processes = Profiles(bbl / "process")
    machine_names = {q["name"] for p in cat["printers"] for q in p["presets"]}
    want_proc = {}
    for n, d in processes.raw.items():
        if d.get("instantiation") != "true":
            continue
        r = processes.get(n)
        compat = [m for m in r.get("compatible_printers", []) if m in machine_names]
        if compat:
            want_proc[n] = (r, compat)
    check("process presets", sorted(q["name"] for q in cat["processes"]) == sorted(want_proc), f"{len(cat['processes'])} presets")
    bad = []
    for q in cat["processes"]:
        r, compat = want_proc.get(q["name"], (None, None))
        if r is None:
            continue
        if q["printerPresets"] != compat or float(r["layer_height"]) != q["layerHeightMm"]:
            bad.append(q["name"])
            continue
        for k, v in q["settings"].items():
            if r.get(k) != v:
                bad.append(f"{q['name']}: {k}")
                break
    check("process preset values", not bad, "; ".join(bad[:5]) or f"{sum(len(q['settings']) for q in cat['processes'])} values")

    for status, name, detail in results:
        print(f"{status:<10} {name:<40} {detail}")
    failed = sum(1 for r in results if r[0] == "failed")
    print(f"catalog: {len(results) - failed} passed, {failed} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

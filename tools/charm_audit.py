"""Read-only diagnostics for the two Charm process targets. Never signs off a job."""
import argparse
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile


def inspect(path: Path, target: str):
    errors = []
    report = {"target": target, "issues": errors, "release": "NOT VERIFIED"}
    with ZipFile(path) as archive:
        if len(set(archive.namelist())) != len(archive.namelist()):
            raise ValueError("Duplicate archive member")
        if sum(i.file_size for i in archive.infolist()) > 512 * 1024**2:
            raise ValueError("Archive exceeds audit limit")
        if "Metadata/project_settings.config" not in archive.namelist():
            errors.append("Missing native configuration")
            return report
        settings = json.loads(archive.read("Metadata/project_settings.config"))
        report["settings_count"] = len(settings)
        x2d = target == "X2D"
        fields = {
            "printer_model": "Bambu Lab " + target,
            "filament_ids": ["GFA00", "GFA10"] if x2d else ["GFG99"],
            "filament_type": ["PLA", "PLA"] if x2d else ["PETG"],
            "nozzle_diameter": ["0.2", "0.4"] if x2d else ["0.4"],
        }
        if x2d:
            fields.update(filament_map=["2", "1"], filament_nozzle_map=["2", "1"])
        for key, expected in fields.items():
            if settings.get(key) != expected:
                errors.append(f"{key} differs from target {expected}")
        if settings.get("sparse_infill_pattern") == "rectilinear":
            errors.append("Invalid sparse infill identifier")
        if settings.get("filament_multi_colour") != settings.get("filament_colour"):
            errors.append("Filament colour metadata disagrees")
        for key in ["machine_start_gcode", "machine_end_gcode", "filament_flow_ratio",
                    "filament_max_volumetric_speed", "filament_settings_id", "printer_settings_id",
                    "nozzle_temperature_range_low", "nozzle_temperature_range_high", "retraction_length"]:
            if not settings.get(key):
                errors.append(f"Missing {key}")
        for key, expected in [("textured_plate_temp", {"55"} if x2d else {"80"}),
                              ("nozzle_temperature", {"220", "245"} if x2d else {"255"})]:
            for field in [key, key + "_initial_layer"]:
                values = settings.get(field)
                if not isinstance(values, list) or set(values) != expected:
                    errors.append(f"Missing or unexpected {field}")
        jobs = []
        for name in archive.namelist():
            if not re.fullmatch(r"Metadata/plate_\d+\.gcode", name):
                continue
            data = archive.read(name)
            digest = hashlib.md5(data, usedforsecurity=False).hexdigest()
            if name + ".md5" not in archive.namelist() or archive.read(name + ".md5").decode().strip().lower() != digest:
                errors.append(f"Invalid G-code checksum for {name}")
            header = data[:8192].decode(errors="replace")
            time = re.search(r"total estimated time: ([^\r\n;]+)", header)
            jobs.append({"file": name, "md5": digest, "estimated_time": time[1] if time else None})
        report["jobs"] = jobs
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=["A1", "X2D"])
    parser.add_argument("project", type=Path)
    args = parser.parse_args()
    result = inspect(args.project, args.target)
    print(json.dumps(result, indent=2))
    raise SystemExit(int(bool(result["issues"])))

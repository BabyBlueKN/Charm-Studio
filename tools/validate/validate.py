"""Independently check STL and STEP exports and imported-artwork contours against a JSON manifest."""

import argparse
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from typing import Any

import networkx as nx
import numpy as np
import trimesh

# Run with python -I (isolated), which leaves this folder off sys.path: add it explicitly.
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from contours import contour_area, contour_bounds, validate_contour


def number(value: Any, label: str) -> float:
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError(f"{label} must be a finite number")
    return float(value)


def bounds(value: Any) -> list[list[float]]:
    if not isinstance(value, list) or len(value) != 2 or any(
        not isinstance(row, list) or len(row) != 3 for row in value
    ):
        raise ValueError("bounds must contain two XYZ triples")
    result = [[number(component, "bounds component") for component in row] for row in value]
    if any(low > high for low, high in zip(*result)):
        raise ValueError("bounds minimum exceeds maximum")
    return result


def expectations(value: Any) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError("expect must be an object")
    result = {"watertight": value.get("watertight", True)}
    if type(result["watertight"]) is not bool:
        raise ValueError("watertight must be a boolean")
    for key, default in (("boundsTol", 0.01), ("volumeRelTol", 0.002)):
        result[key] = number(value.get(key, default), key)
        if result[key] < 0:
            raise ValueError(f"{key} must be nonnegative")
    if "bounds" in value:
        result["bounds"] = bounds(value["bounds"])
    if "volume" in value:
        result["volume"] = number(value["volume"], "volume")
    if "size" in value:
        size = value["size"]
        if not isinstance(size, list) or len(size) != 3:
            raise ValueError("size must be [dx, dy, dz] (null for an unchecked axis)")
        result["size"] = [None if v is None else number(v, "size") for v in size]
        result["sizeTol"] = number(value.get("sizeTol", 0.01), "sizeTol")
    if "sections" in value:
        sections = value["sections"]
        if not isinstance(sections, list):
            raise ValueError("sections must be a list")
        result["sections"] = []
        for sec in sections:
            if not isinstance(sec, dict) or not isinstance(sec.get("wires"), list):
                raise ValueError("each section needs z and wires")
            wires = [[number(w[0], "wire dx"), number(w[1], "wire dy")] for w in sec["wires"]]
            result["sections"].append({"z": number(sec.get("z"), "z"), "wires": wires, "tol": number(sec.get("tol", 0.01), "tol"), "label": str(sec.get("label", ""))})
    if "bodies" in value:
        count = value["bodies"]
        if type(count) is not int or count < 0:
            raise ValueError("bodies must be a nonnegative integer")
        result["bodies"] = count
    return result


def inspect_stl(path: Path) -> dict[str, Any]:
    mesh = trimesh.load_mesh(path, file_type="stl", process=False)
    if not isinstance(mesh, trimesh.Trimesh) or len(mesh.faces) == 0:
        raise ValueError("STL contains no triangles")
    if not np.isfinite(mesh.vertices).all():
        raise ValueError("STL contains nonfinite vertices")
    # Weld on a 1e-8 mm decimal grid and retain all triangles for diagnostics.
    mesh.merge_vertices(digits_vertex=8, merge_norm=True)
    connectivity = nx.Graph()
    connectivity.add_nodes_from(range(len(mesh.vertices)))
    connectivity.add_edges_from(mesh.edges_unique.tolist())
    return {
        "triangles": len(mesh.faces),
        "is_watertight": bool(mesh.is_watertight),
        "is_winding_consistent": bool(mesh.is_winding_consistent),
        "volume": number(float(mesh.volume), "STL signed volume"),
        "bounds": bounds(mesh.bounds.tolist()),
        "bodies": nx.number_connected_components(connectivity),
        "degenerate_triangles": int(np.count_nonzero(~mesh.nondegenerate_faces(height=1e-8))),
    }


def find_freecad() -> Path | None:
    for name in ("freecadcmd", "FreeCADCmd"):
        executable = shutil.which(name)
        if executable:
            return Path(executable).resolve()
    if os.name == "nt":
        roots = [Path("C:/Program Files")]
        # winget installs FreeCAD per user under %LOCALAPPDATA%\Programs.
        if os.environ.get("LOCALAPPDATA"):
            roots.append(Path(os.environ["LOCALAPPDATA"]) / "Programs")
        candidates = [d for root in roots if root.is_dir() for d in root.glob("FreeCAD*")]
        for directory in sorted(candidates, key=lambda d: d.name, reverse=True):
            for name in ("FreeCADCmd.exe", "freecadcmd.exe"):
                executable = directory / "bin" / name
                if executable.is_file():
                    return executable
    return None


STEP_SCRIPT = """
import json
from pathlib import Path
import Part

shape = Part.read(INPUT)
if shape.isNull():
    raise ValueError("STEP contains no shape")
# BoundBox can be loose on curved surfaces (it bounds a torus's control polygon: 13 / cos 22.5°
# instead of 13 mm). optimalBoundingBox measures the actual surfaces.
try:
    box = shape.optimalBoundingBox(False, False)
except Exception:
    box = shape.BoundBox
solids = len(shape.Solids)
shells = shape.Shells
result = {
    "solids": solids,
    "bodies": solids,
    "volume": shape.Volume,
    "bounds": [[box.XMin, box.YMin, box.ZMin], [box.XMax, box.YMax, box.ZMax]],
    "is_valid": shape.isValid(),
    "is_watertight": bool(solids and shells and all(shell.isClosed() for shell in shells)),
}
# Horizontal sections of the exact solid: the bounding-box size of every closed contour.
import FreeCAD
sections = []
for z in SECTIONS:
    wires = shape.slice(FreeCAD.Vector(0, 0, 1), z)
    sizes = sorted(([w.BoundBox.XLength, w.BoundBox.YLength] for w in wires), key=lambda s: (-s[0], -s[1]))
    sections.append({"z": z, "wires": sizes, "closed": all(w.isClosed() for w in wires)})
result["sections"] = sections
Path(OUTPUT).write_text(json.dumps(result, allow_nan=False), encoding="utf-8")
"""


def inspect_step(path: Path, executable: Path, sections: list[float] | None = None) -> dict[str, Any]:
    with tempfile.TemporaryDirectory(prefix="cad-step-", dir=Path(__file__).resolve().parent) as temp:
        script = Path(temp) / "inspect_export.py"
        output = Path(temp) / "measurements.json"
        script.write_text(
            f"INPUT = {ascii(str(path))}\nOUTPUT = {ascii(str(output))}\nSECTIONS = {sections or []!r}\n" + STEP_SCRIPT,
            encoding="utf-8",
        )
        process = subprocess.run(
            [str(executable), str(script)],
            cwd=temp,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            encoding="utf-8",
            errors="replace",
            timeout=600,
        )
        if process.returncode or not output.is_file():
            details = (process.stderr.strip() or process.stdout.strip())[-2000:]
            raise ValueError(f"FreeCAD produced no usable result (exit {process.returncode}): {details}")
        result = json.loads(output.read_text(encoding="utf-8"))
        result["bounds"] = bounds(result["bounds"])
        result["volume"] = number(result["volume"], "STEP volume")
        return result


def check_measurements(
    kind: str, actual: dict[str, Any], expected: dict[str, Any]
) -> dict[str, dict[str, Any]]:
    checks: dict[str, dict[str, Any]] = {}

    def check(key: str, target: Any, observed: Any, passed: bool, **details: Any) -> None:
        checks[key] = {"expected": target, "actual": observed, "passed": passed, **details}

    closed = actual["is_watertight"]
    check("watertight", expected["watertight"], closed, closed == expected["watertight"])
    if kind == "stl":
        consistent = actual["is_winding_consistent"]
        check("winding_consistent", True, consistent, consistent)
        count = actual["degenerate_triangles"]
        check("degenerate_triangles", 0, count, count == 0)
        if closed:
            signed = actual["volume"]
            check("positive_signed_volume", "> 0", signed, signed > 0)
    else:
        valid = actual["is_valid"]
        check("valid", True, valid, valid)
    if "bounds" in expected:
        limit = expected["boundsTol"]
        error = max(
            abs(observed - target)
            for actual_row, expected_row in zip(actual["bounds"], expected["bounds"])
            for observed, target in zip(actual_row, expected_row)
        )
        check("bounds", expected["bounds"], actual["bounds"], error <= limit, tolerance=limit)
    if "volume" in expected:
        target = expected["volume"]
        observed = actual["volume"]
        limit = expected["volumeRelTol"]
        check(
            "volume", target, observed, abs(observed - target) <= abs(target) * limit,
            relative_tolerance=limit,
        )
    if "bodies" in expected:
        check("bodies", expected["bodies"], actual["bodies"], actual["bodies"] == expected["bodies"])
    if "size" in expected:
        (x0, y0, z0), (x1, y1, z1) = actual["bounds"]
        observed = [x1 - x0, y1 - y0, z1 - z0]
        limit = expected["sizeTol"]
        ok = all(t is None or abs(o - t) <= limit for o, t in zip(observed, expected["size"]))
        check("size", expected["size"], [round(v, 5) for v in observed], ok, tolerance=limit)
    for sec in expected.get("sections", []):
        got = next((s for s in actual.get("sections", []) if abs(s["z"] - sec["z"]) < 1e-9), None)
        observed = [[round(a, 5), round(b, 5)] for a, b in got["wires"]] if got else None
        ok = bool(got) and got["closed"] and len(got["wires"]) == len(sec["wires"]) and all(
            abs(a - c) <= sec["tol"] and abs(b - d) <= sec["tol"] for (a, b), (c, d) in zip(got["wires"], sec["wires"])
        )
        key = f"section z={sec['z']:g}" + (f" ({sec['label']})" if sec["label"] else "")
        check(key, sec["wires"], observed, ok, tolerance=sec["tol"])
    return checks


def validate_case(case: Any, index: int, directory: Path) -> dict[str, Any]:
    result: dict[str, Any] = {"name": f"case {index}", "status": "failed"}
    try:
        if not isinstance(case, dict):
            raise ValueError("case must be an object")
        name, filename, kind = (case.get(key) for key in ("name", "file", "kind"))
        if not isinstance(name, str) or not name.strip():
            raise ValueError("name must be a nonempty string")
        result["name"] = name
        if not isinstance(filename, str) or not filename or Path(filename).anchor:
            raise ValueError("file must be a path relative to the manifest")
        if kind not in ("stl", "step", "contour"):
            raise ValueError("kind must be stl, step or contour")
        result.update(file=filename, kind=kind)
        path = (directory / filename).resolve()
        raw = case.get("expect")
        if kind == "contour":
            if not isinstance(raw, dict):
                raise ValueError("expect must be an object")
            actual, checks = validate_contour(path, raw, directory)
            result.update(actual=actual, checks=checks)
            if all(check["passed"] for check in checks.values()):
                result["status"] = "passed"
            return result
        if isinstance(raw, dict) and isinstance(raw.get("fromContour"), dict):
            # Volume and bounds of an extruded outline, from shapely's own area of the contour file.
            src = raw["fromContour"]
            h = number(src.get("height"), "height")
            contour = (directory / str(src.get("file"))).resolve()
            minx, miny, maxx, maxy = contour_bounds(contour)
            raw = {**raw, "volume": contour_area(contour) * h, "bounds": [[minx, miny, 0.0], [maxx, maxy, h]]}
            raw.pop("fromContour")
        expected = expectations(raw)
        if kind == "stl":
            actual = inspect_stl(path)
        else:
            executable = find_freecad()
            if executable is None:
                return dict(result, status="not_run", reason="FreeCAD not installed")
            if not path.is_file():
                raise ValueError(f"export file does not exist: {filename}")
            actual = inspect_step(path, executable, [s["z"] for s in expected.get("sections", [])])
        checks = check_measurements(kind, actual, expected)
        result.update(actual=actual, checks=checks)
        if all(check["passed"] for check in checks.values()):
            result["status"] = "passed"
    except Exception as exc:
        result["reason"] = f"{type(exc).__name__}: {exc}"
    return result


def print_report(cases: list[dict[str, Any]]) -> None:
    print(f"{'Status':<9}  {'Case':<28}  Details")
    print(f"{'-' * 9}  {'-' * 28}  {'-' * 40}")
    for case in cases:
        metrics = [f"{key}={value}" for key, value in case.get("actual", {}).items() if key != "sections"]
        failures = [
            f"{key}: expected {check['expected']}, got {check['actual']}"
            for key, check in case.get("checks", {}).items() if not check["passed"]
        ]
        details = " | ".join(metrics + failures) or case.get("reason", "")
        name = " ".join(case["name"].split())
        print(f"{case['status']:<9}  {name:<28}  {' '.join(details.split())}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--report", type=Path, help="defaults to report.json beside the manifest")
    args = parser.parse_args()
    manifest = args.manifest.absolute()
    report = args.report or manifest.with_name("report.json")
    cases: list[dict[str, Any]] = []
    manifest_error = None
    try:
        document = json.loads(manifest.read_text(encoding="utf-8-sig"))
        if not isinstance(document, dict) or not isinstance(document.get("cases"), list):
            raise ValueError("manifest must contain a cases array")
        cases = [
            validate_case(case, index, manifest.parent)
            for index, case in enumerate(document["cases"], 1)
        ]
    except (OSError, ValueError, RecursionError) as exc:
        manifest_error = f"{type(exc).__name__}: {exc}"
        print(f"Manifest error: {manifest_error}")
    print_report(cases)
    summary = {
        status: sum(case["status"] == status for case in cases)
        for status in ("passed", "failed", "not_run")
    }
    print(", ".join(f"{count} {status}" for status, count in summary.items()))
    result: dict[str, Any] = {"cases": cases, "summary": summary}
    if manifest_error:
        result["manifest_error"] = manifest_error
    try:
        if report.resolve() == manifest.resolve():
            raise ValueError("report path would overwrite the manifest")
        report.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    except (OSError, ValueError) as exc:
        print(f"Report error: {exc}")
        return 2
    print(f"Report: {report}")
    return 2 if manifest_error or summary["failed"] else 0


if __name__ == "__main__":
    raise SystemExit(main())

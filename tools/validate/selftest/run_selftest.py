"""Exercise the independent validator with hand-authored STL geometry."""

import json
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory

VALIDATOR = Path(__file__).resolve().parents[1] / "validate.py"
VERTICES = (
    (0, 0, 0), (20, 0, 0), (20, 20, 0), (0, 20, 0),
    (0, 0, 20), (20, 0, 20), (20, 20, 20), (0, 20, 20),
)
# Outward normals and counterclockwise corners as viewed from outside.
SIDES = (
    ((0, 0, -1), (0, 3, 2, 1)),
    ((0, -1, 0), (0, 1, 5, 4)),
    ((1, 0, 0), (1, 2, 6, 5)),
    ((0, 1, 0), (2, 3, 7, 6)),
    ((-1, 0, 0), (3, 0, 4, 7)),
    ((0, 0, 1), (4, 5, 6, 7)),
)


def write_cube(path: Path, *, open_top: bool = False) -> None:
    sides = SIDES[:-1] if open_top else SIDES
    with path.open("wb") as stream:
        stream.write(b"Independent cube self-test".ljust(80, b"\0"))
        stream.write(struct.pack("<I", 2 * len(sides)))
        for normal, (a, b, c, d) in sides:
            for i, j, k in ((a, b, c), (a, c, d)):
                stream.write(struct.pack("<12fH", *normal, *VERTICES[i], *VERTICES[j], *VERTICES[k], 0))


def require(condition: bool, message: str) -> None:
    if not condition:
        raise AssertionError(message)


def check_catalog_installation(directory: Path) -> None:
    resources = directory / "Studio resources"
    profile = resources / "profiles" / "BBL.json"
    profile.parent.mkdir(parents=True)
    catalog = directory / "catalog.json"
    catalog.write_text(json.dumps({"source": {"profilesVersion": "02.09.00.89"}}), encoding="utf-8")
    command = [sys.executable, "-I", str(VALIDATOR.with_name("catalog.py")), str(catalog), "--studio", str(resources)]

    profile.write_text(json.dumps({"version": "02.09.00.74"}), encoding="utf-8")
    mismatch = subprocess.run(command, capture_output=True, encoding="utf-8")
    require(mismatch.returncode == 1, mismatch.stderr)
    require("expected 02.09.00.89, found 02.09.00.74" in mismatch.stdout, mismatch.stdout)
    require(str(profile) in mismatch.stdout, mismatch.stdout)

    profile.write_text(json.dumps({"version": "02.09.00.89"}), encoding="utf-8")
    missing_rules = subprocess.run(command, capture_output=True, encoding="utf-8")
    require(missing_rules.returncode == 1, missing_rules.stderr)
    require("multi_nozzle_rules.json" in missing_rules.stdout, missing_rules.stdout)
    require(not missing_rules.stderr, missing_rules.stderr)


def main() -> None:
    with TemporaryDirectory(prefix="cad-validation-selftest-", dir=VALIDATOR.parent) as temp:
        directory = Path(temp)
        check_catalog_installation(directory)
        write_cube(directory / "closed.stl")
        write_cube(directory / "open.stl", open_top=True)
        manifest = directory / "manifest.json"
        report = directory / "report.json"
        expected_bounds = [[0, 0, 0], [20, 20, 20]]
        cases = [
            {
                "name": "Closed cube", "file": "closed.stl", "kind": "stl",
                "expect": {"volume": 8000, "bounds": expected_bounds, "bodies": 1},
            },
            {"name": "Open cube", "file": "open.stl", "kind": "stl", "expect": {}},
        ]
        manifest.write_text(json.dumps({"cases": cases}), encoding="utf-8")
        command = [sys.executable, "-I", str(VALIDATOR), str(manifest), "--report", str(report)]
        mixed = subprocess.run(command)
        require(mixed.returncode == 2, f"Mixed manifest should exit 2, got {mixed.returncode}")
        result = json.loads(report.read_text(encoding="utf-8"))
        closed, opened = result["cases"]
        require(closed["status"] == "passed", str(closed))
        require(closed["actual"]["volume"] == 8000, str(closed))
        require(closed["actual"]["bounds"] == expected_bounds, str(closed))
        require(closed["actual"]["triangles"] == 12, str(closed))
        require(opened["status"] == "failed", str(opened))
        require(opened["actual"]["triangles"] == 10, str(opened))
        require(opened["checks"]["watertight"] == {
            "expected": True, "actual": False, "passed": False,
        }, str(opened))
        manifest.write_text(json.dumps({"cases": cases[:1]}), encoding="utf-8")
        passing = subprocess.run(command)
        require(passing.returncode == 0, f"Closed-only manifest should exit 0, got {passing.returncode}")

        # Size check: the right bounding-box size passes, a wrong one fails; null skips an axis.
        sized = [
            {"name": "Size right", "file": "closed.stl", "kind": "stl", "expect": {"size": [20, None, 20]}},
            {"name": "Size wrong", "file": "closed.stl", "kind": "stl", "expect": {"size": [20, 20, 20.05]}},
        ]
        manifest.write_text(json.dumps({"cases": sized}), encoding="utf-8")
        subprocess.run(command)
        right, wrong = json.loads(report.read_text(encoding="utf-8"))["cases"]
        require(right["status"] == "passed", str(right))
        require(wrong["status"] == "failed" and not wrong["checks"]["size"]["passed"], str(wrong))

        # Sections (STEP, FreeCAD): a box FreeCAD makes itself, 20 x 10 x 5 mm.
        sys.path.insert(0, str(VALIDATOR.parent))
        from validate import find_freecad  # noqa: E402

        freecad = find_freecad()
        if freecad is None:
            print("FreeCAD not installed: section checks not exercised.")
        else:
            box = directory / "box.step"
            maker = directory / "make_box.py"
            maker.write_text(f"import Part\nPart.makeBox(20, 10, 5).exportStep({ascii(str(box))})\n", encoding="utf-8")
            subprocess.run([str(freecad), str(maker)], cwd=directory, capture_output=True, timeout=300)
            require(box.is_file(), "FreeCAD did not write the self-test STEP box")
            sections = [
                {"name": "Sections right", "file": "box.step", "kind": "step", "expect": {"size": [20, 10, 5], "sections": [
                    {"z": 2.5, "wires": [[20, 10]]}, {"z": 5.01, "wires": []}]}},
                {"name": "Sections wrong size", "file": "box.step", "kind": "step", "expect": {"sections": [{"z": 2.5, "wires": [[20, 10.05]]}]}},
                {"name": "Sections wrong count", "file": "box.step", "kind": "step", "expect": {"sections": [{"z": 2.5, "wires": [[20, 10], [5, 5]]}]}},
            ]
            manifest.write_text(json.dumps({"cases": sections}), encoding="utf-8")
            subprocess.run(command)
            ok, bad_size, bad_count = json.loads(report.read_text(encoding="utf-8"))["cases"]
            require(ok["status"] == "passed", str(ok))
            require(bad_size["status"] == "failed", str(bad_size))
            require(bad_count["status"] == "failed", str(bad_count))
    print("Self-test passed: closed cube accepted, open cube rejected, size and section checks verified, exit codes verified.")


if __name__ == "__main__":
    main()

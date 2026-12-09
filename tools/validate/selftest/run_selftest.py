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


def main() -> None:
    with TemporaryDirectory(prefix="cad-validation-selftest-", dir=VALIDATOR.parent) as temp:
        directory = Path(temp)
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
    print("Self-test passed: closed cube accepted, open cube rejected, exit codes verified.")


if __name__ == "__main__":
    main()

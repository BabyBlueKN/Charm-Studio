# Independent export validation

Use Python 3.12. From the repository root, run:

```text
python -m venv tools/validate/.venv
tools/validate/.venv/Scripts/python.exe -I -m pip install -r tools/validate/requirements.txt
tools/validate/.venv/Scripts/python.exe -I tools/validate/validate.py path/to/manifest.json --report path/to/report.json
tools/validate/.venv/Scripts/python.exe -I tools/validate/selftest/run_selftest.py
```

On POSIX, replace `tools/validate/.venv/Scripts/python.exe` with `tools/validate/.venv/bin/python`. With the environment activated, the self-test command is `python -I tools/validate/selftest/run_selftest.py`.

Run `node tools/validate/run.mjs` to install the pinned dependencies, run the separate fixture generator, and validate `tools/validate/out/manifest.json`. The wrapper writes `tools/validate/out/report.json` and exits 1 if the generator is missing.

Set `BAMBU_STUDIO_DIR` to the installation folder containing `bambu-studio.exe` to use that Studio installation for both catalog and slicer checks. The catalog check requires the profile version recorded in `packages/catalog/data/bambu.json` and reports the selected path and version if they differ.

## Manifest and results

```json
{
  "cases": [
    {
      "name": "20 mm cube",
      "file": "cube.stl",
      "kind": "stl",
      "expect": {
        "bounds": [[0, 0, 0], [20, 20, 20]],
        "boundsTol": 0.01,
        "volume": 8000,
        "volumeRelTol": 0.002,
        "watertight": true,
        "bodies": 1
      }
    }
  ]
}
```

File paths are relative to the manifest directory. Bounds are optional and checked per coordinate in mm. Volume is optional and checked against the absolute expected volume times the relative tolerance. An expected volume of zero requires an exact zero. Watertightness defaults to true. Body count is optional. The CLI prints a table and writes JSON with case status, measurements, and individual checks. If omitted, `--report` defaults to `report.json` beside the manifest. An exit code of 0 means every case that ran passed. A failed case, invalid manifest, or report write failure exits 2. Check the count of `not_run` cases when interpreting exit 0.

## What the tool verifies

- Binary and ASCII STL are read with Trimesh without automatic mesh processing. The validator welds vertices on a 1e-8 mm decimal grid and measures triangle count, vertex-connected bodies, bounds, signed volume, watertightness, winding consistency, and degenerate triangles. Inconsistent winding, degenerates, and nonpositive signed volume on a watertight mesh fail validation. The signed volume of an open mesh is a diagnostic and does not establish an enclosed volume.
- STEP uses a separate FreeCAD command-line process to read the B-rep and measure bounds, volume, and solid count. It checks `isValid()` and treats shapes with solids and all shells closed as watertight. The executable is discovered on PATH or under `C:\Program Files\FreeCAD*\bin`. If it is unavailable, STEP cases are marked `not_run` with the reason `FreeCAD not installed`.
- The validator reads the exported files directly and uses no application TypeScript. It does not establish agreement with the application's internal model beyond the supplied expectations, prove freedom from STL self-intersections, validate 3MF or slicer compatibility, or verify print outcomes. Supply independently established expected dimensions and volume.

The pinned libraries are Trimesh (MIT), NumPy (BSD-3-Clause, with bundled wheel notices), and NetworkX (BSD-3-Clause).

"""Import the exact owner-supplied Charm reference kit into this repository.

Usage (from a current checkout):
  python tools/import_charm_reference_kit.py PATH_TO_STARTER_ZIP

The script verifies both archive hashes, retains the nested original ZIP, and
extracts its Reference/ tree. It does not edit application source, commit, push,
or execute any CAD/slicer files. Historical print projects remain unqualified.
"""
import argparse
import hashlib
import io
from pathlib import Path
import zipfile

STARTER = "61d3e722bdab6eabceb8d67718546cb3c61174ed3406c6657c0c3144a1870e25"
INNER = "bb9c2928a492f3a412f49eab1aa8ff3356995fa4d9db1e1811b3b5455183cd87"
INNER_NAME = "Charm_Cookie_Cutter_Standard_R23_3_Reference_Kit.zip"

def digest(data):
    return hashlib.sha256(data).hexdigest()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("starter_zip", type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parent.parent
    destination = root / "reference" / "charm-cookie-cutter" / "R23.3-P1"
    raw = args.starter_zip.read_bytes()
    if digest(raw) != STARTER:
        raise SystemExit("Starter archive SHA-256 mismatch; use the original supplied ZIP.")
    with zipfile.ZipFile(io.BytesIO(raw)) as outer:
        inner = outer.read(INNER_NAME)
        if digest(inner) != INNER:
            raise SystemExit("Nested reference archive SHA-256 mismatch.")
    pending = {destination / INNER_NAME: inner}
    with zipfile.ZipFile(io.BytesIO(inner)) as archive:
        if archive.testzip() is not None:
            raise SystemExit("Corrupt nested archive.")
        for entry in archive.infolist():
            if entry.is_dir():
                continue
            target = (destination / entry.filename).resolve()
            if not target.is_relative_to(destination.resolve()):
                raise SystemExit("Unsafe archive path: " + entry.filename)
            if target in pending:
                raise SystemExit("Duplicate archive path: " + entry.filename)
            pending[target] = archive.read(entry)
    for target, data in pending.items():
        if target.exists() and (not target.is_file() or target.read_bytes() != data):
            raise SystemExit("Refusing to overwrite different existing file: " + str(target))
    for target, data in pending.items():
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            target.write_bytes(data)
    for target, data in pending.items():
        if digest(target.read_bytes()) != digest(data):
            raise SystemExit("Post-import validation failed: " + str(target))
    print(f"Verified and imported {len(pending)} files in {destination}")
    print("Review git status; stage only reference/charm-cookie-cutter/R23.3-P1.")
    print("Update CURRENT_STANDARD.md to reflect verified availability, commit, and push.")

if __name__ == "__main__":
    main()

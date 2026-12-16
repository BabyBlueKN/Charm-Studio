"""Compile the DuoLock parts and the groove tool to worker-readable OCCT B-reps: writes duolockParts.json.
A released file is never rewritten (delete it only while the lock is unreleased)."""
import json
from io import BytesIO

from lock import P, ROOT, printed, tool


def brep(part):
    assert part.isValid() and len(part.Solids()) == 1
    data = BytesIO()
    part.Solids()[0].exportBrep(data)
    return data.getvalue().decode("ascii")


target = ROOT/"packages/kernel/src/occt/duolockParts.json"
assert not target.exists(), f"{target} is released and must not change"
parts = {name: brep(s) for name, s in printed().items()}
target.write_text(json.dumps(dict(revision=P.revision, **parts, tool=brep(tool())), indent=2) + "\n", newline="\n")
print(target)

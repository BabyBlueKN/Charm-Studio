"""Compile a WedgeLock revision to worker-readable OCCT B-reps: WEDGE=v7.1 python compile_wedge.py writes v71Parts.json.
A released file is never rewritten."""
import json
from io import BytesIO

from wedge import NAME, P, ROOT, handle, tool


def brep(part):
    assert part.isValid() and len(part.Solids()) == 1
    data = BytesIO()
    part.Solids()[0].exportBrep(data)
    return data.getvalue().decode("ascii")


target = ROOT/f"packages/kernel/src/occt/{NAME.replace('.', '')}Parts.json"
assert not target.exists(), f"{target} is released and must not change"
# V7.1 changes only the recess: the app takes the released V7 handle.
parts = {} if NAME == "v7.1" else dict(handle=brep(handle(P)))
target.write_text(json.dumps(dict(revision=P.revision, **parts, tool=brep(tool(P))), indent=2)+"\n", newline="\n")
print(target)

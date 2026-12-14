"""Compile Handle V7 WedgeLock to worker-readable OCCT B-reps (v7Parts.json). Earlier revisions' files are never rewritten."""
import json
from io import BytesIO

from wedge import P, ROOT, handle, tool


def brep(part):
    assert part.isValid() and len(part.Solids()) == 1
    data = BytesIO()
    part.Solids()[0].exportBrep(data)
    return data.getvalue().decode("ascii")


target = ROOT/"packages/kernel/src/occt/v7Parts.json"
target.write_text(json.dumps(dict(revision=P.revision, handle=brep(handle(P)), tool=brep(tool(P))), indent=2)+"\n")
print(target)

"""Compile Handle V6.1 to worker-readable OCCT B-reps. V6.0 (v6Parts.json) is never rewritten."""
import json
from io import BytesIO

from click61_fit import P, ROOT, handle, tool


def brep(part):
    assert part.isValid() and len(part.Solids()) == 1
    data = BytesIO()
    part.Solids()[0].exportBrep(data)
    return data.getvalue().decode("ascii")


target = ROOT/"packages/kernel/src/occt/v61Parts.json"
target.write_text(json.dumps(dict(revision=P.revision, handle=brep(handle(P)), tool=brep(tool(P))), indent=2)+"\n")
print(target)

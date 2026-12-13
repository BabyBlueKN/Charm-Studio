"""Compile the immutable design revision to worker-readable OCCT B-reps."""
from click_motion import P as p, ROOT, json
from click_fit import assembly, body, stamp, cone, disk
from io import BytesIO

def brep(part):
    assert part.isValid() and len(part.Solids()) == 1
    data = BytesIO()
    part.Solids()[0].exportBrep(data)
    return data.getvalue().decode("ascii")

handle = assembly(body(p),p,0).translate((0,0,p.depth-p.endGap))
boss = stamp(p)[1]
cut = disk(p.opening/2,-p.straight,p.straight+1).fuse(
    cone(p.floor/2,p.opening/2,-p.depth,p.depth-p.straight)).cut(boss).clean()
tool = cut.rotate((0,0,0),(1,0,0),180)
target = ROOT/"packages/kernel/src/occt/v6Parts.json"
target.write_text(json.dumps(dict(handle=brep(handle),tool=brep(tool)),indent=2)+"\n")

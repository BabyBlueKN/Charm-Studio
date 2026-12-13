"""V6 reverse cone, centered nominal geometry. No manufactured fit claim."""
from model import *
from round_study import cone
from check import check_shape
from math import atan, degrees

C = SimpleNamespace(**(vars(P) | json.loads((ROOT/"packages/defaults/research/v6-cone.json").read_text())))


def build(p):
    r,R,b = p.rootD/2,p.bossD/2,p.flats/2
    m,d,c = p.coupon/2,p.depth,p.clearance
    if p.back-d < 1.5 or not 0 < b < r < R:
        raise ValueError("Check web thickness, flats and taper")
    # One straight generator from floor to rear. No collar or step.
    cutter = cone(r,R,-d,d)
    boss = cutter.intersect(box(-R-1,R+1,-b,b,-d,0))
    opening = cone(p.floor/2,p.opening/2,-d,d)
    stamp = box(-m,m,-m,m,-p.back,0).cut(opening).fuse(spin(boss,p.insert)).clean()
    length = d-p.endGap
    skirt = cone(p.floor/2+(p.opening-p.floor)*p.endGap/(2*d)-c,
                 p.opening/2-c,-length,length)
    shoulder = disk(p.seatR,0,p.plate)
    upper = grip(p).intersect(disk(p.seatR,0,p.height+p.plate+1))
    # The entry clears both flats. Rotating brings opposing conical sectors into contact.
    slot = disk(R+c,-d,d+p.roofGap).intersect(box(-R-1,R+1,-b-c,b+c,-d,1))
    socket = cutter.fuse(disk(R,0,p.roofGap),slot).clean()
    handle = skirt.fuse(shoulder,upper).cut(socket).clean()
    return stamp,handle,spin(boss,p.insert)


def verify(p):
    s,h,boss = build(p)
    result = {"stamp":check_shape(s),"handle":check_shape(h)}
    assert all(f.geomType() in ("PLANE","CONE") for f in boss.Faces())
    for z,expected in [(-p.depth,p.rootD),(-p.depth/2,(p.rootD+p.bossD)/2),(0,p.bossD)]:
        # Horizontal section along the unrestricted axis of the boss.
        edges = spin(boss,-p.insert).intersect(cq.Edge.makeLine((-10,0,z),(10,0,z)))
        assert abs(sum(e.Length() for e in edges.Edges())-expected)<1e-6
    for dz in [0,.1,.5,1,1.5,2,p.depth]:
        assert s.intersect(spin(h,p.insert).translate((0,0,dz))).Volume()<1e-6
    # Continuous containment comes from the full cone subtracted from the handle.
    # Check several OCCT positions and lift at each of the four intended indices.
    for a in [0,15,30,45,60,75,90,180,270]:
        assert s.intersect(spin(h,a)).Volume()<1e-6
    for a in [0,90,180,270]:
        assert s.intersect(spin(h,a).translate((0,0,.05))).Volume()>1e-6
    result["taper_from_axis_deg"] = degrees(atan((p.bossD-p.rootD)/(2*p.depth)))
    result["remaining_mm"] = p.back-p.depth
    result["axial_capture_only"] = True
    print(result)
    (OUT/"cone-audit.json").write_text(json.dumps(result,indent=2)+"\n")


if __name__=="__main__":
    verify(C)

"""Concealed V6 seat. Offline inspection only, dimensions in mm."""
from math import tan, radians, hypot, pi, atan, degrees
from time import perf_counter
from types import SimpleNamespace
import json
from upright import U, finish_handle, ROOT, OUT, cone, disk, box, spin, cq, check_shape
from conical import build as original

F = SimpleNamespace(**(vars(U) | json.loads(
    (ROOT/"packages/defaults/research/v6-flush.json").read_text())))
F.seatR = F.opening/2


def build(p):
    R, h = p.opening/2,p.seatDepth
    slope = tan(radians(p.seatAngle))
    d = p.depth-p.endGap
    waist = R-h*slope
    foot = R-d*slope
    lower = (waist-p.floor/2)/(p.depth-h) if h<p.depth else -1
    if not (0<h<d and 0<lower<slope<=1 and p.back-p.depth>=1.50
            and foot>p.bossD/2+p.clearance+p.leadIn and R>p.hub*2**.5):
        raise ValueError("Invalid taper, web or skirt clearance")
    # Both mating cones end at the same circle in the rear plane. Below the
    # contact band the PLA opening tapers more slowly for internal relief.
    opening = cone(p.floor/2,waist,-p.depth,p.depth-h).fuse(cone(waist,R,-h,h))
    m = p.coupon/2
    boss = original(p)[2]
    stamp = box(-m,m,-m,m,-p.back,0).cut(opening).fuse(boss).clean()
    shell = cone(foot,R,-d,d).fuse(disk(R,0,p.plate))
    handle,upper,roof = finish_handle(p,shell)
    return stamp,handle,upper,roof


def verify(p):
    start = perf_counter()
    s,h,upper,roof = build(p)
    result = dict(stamp=check_shape(s),handle=check_shape(h))
    d,R = p.depth-p.endGap,p.opening/2
    width = p.seatDepth*tan(radians(p.seatAngle))
    area = pi*(2*R-width)*hypot(width,p.seatDepth)
    # Identify contact by the actual common B-rep surface, not a projection.
    def outside(part,kind):
        return max((f for f in part.Faces() if f.geomType()==kind),key=lambda f:f.Area())
    skirt = outside(h,"CONE")
    contact = sum(skirt.intersect(f).Area() for f in s.Faces() if f.geomType()=="CONE")
    assert abs(contact-area)<1e-5,(contact,area)
    wall = outside(h,"CYLINDER")
    assert abs(wall.Area()-2*pi*R*p.plate)<1e-5
    rim = next(e for e in wall.Edges() if e.geomType()=="CIRCLE" and abs(e.Center().z)<1e-7)
    assert abs(rim.Length()-2*pi*R)<1e-5
    assert any(abs(e.Length()-rim.Length())<1e-6 and abs(e.Center().z)<1e-7
               for e in s.Edges() if e.geomType()=="CIRCLE")
    planes = [f for f in h.Faces() if f.geomType()=="PLANE" and f.normalAt().z<-.999]
    assert len(planes)==2
    bed,bridge = sorted(planes,key=lambda f:f.Center().z)
    assert abs(bed.Center().z+d)<1e-6 and abs(bridge.Area()-pi*(p.bridgeD/2)**2)<1e-6
    assert not any(abs(f.Center().z)<1e-6 for f in planes)
    bore = cq.Solid.makeCylinder(p.hole/2,2*p.hub,(0,-p.hub,p.height/2+p.plate),(0,1,0))
    assert h.intersect(bore).Volume()<1e-6
    lower = (R-width-p.floor/2)/(p.depth-p.seatDepth)
    relief = (d-p.seatDepth)*(tan(radians(p.seatAngle))-lower)
    assert relief>0
    # Axisymmetric seat, full-cone socket. Check indexed lifts and both directions.
    for a in (0,15,30,45,60,75,90,180,270):
        assert s.intersect(spin(h,a)).Volume()<1e-6
    for z in (.01,.05,.5,1,1.5,2,p.depth):
        assert s.intersect(spin(h,p.insert).translate((0,0,z))).Volume()<1e-6
    for a in (0,90,180,270):
        assert s.intersect(spin(h,a).translate((0,0,.05))).Volume()>1e-6
    result.update(contact_mm2=contact,projected_mm2=pi*(2*R-width)*width,
                  radial_width_mm=width,foot_clearance_mm=relief,
                  floor_gap_mm=p.endGap,bed_mm2=bed.Area(),seat_angle_deg=p.seatAngle,
                  lower_wall_deg=degrees(atan(lower)),seat_step_mm=0,
                  roof_bridge_mm=p.bridgeD,backing_web_mm=p.back-p.depth,
                  seconds=perf_counter()-start)
    return result


def sensitivity(p):
    # Only the recess diameter varies. The boss and the PETG socket stay nominal.
    _,h,_,_ = build(p)
    data = []
    for error in (-.10,-.05,.05,.10):
        variant = SimpleNamespace(**(vars(p)|dict(opening=p.opening+2*error)))
        s = build(variant)[0]
        rise = max(0,-error/tan(radians(p.seatAngle)))
        # First observe the outer seat with the flats aligned for entry.
        entry = spin(h,p.insert)
        assert s.intersect(entry.translate((0,0,rise))).Volume()<1e-6
        if error<0:
            assert s.intersect(entry.translate((0,0,rise-.01))).Volume()>1e-6
            assert s.intersect(h.translate((0,0,rise))).Volume()>1e-6
        else:
            assert s.intersect(h).Volume()<1e-6
        data.append(dict(recess_radius_error_mm=error,entry_rise_mm=round(rise,4),
                         seam_radial_gap_mm=max(0,error),capture_blocked=error<0))
    return data


if __name__=="__main__":
    report = verify(F)
    print(report,flush=True)
    trial = SimpleNamespace(**(vars(F)|dict(seatDepth=.80)))
    assert verify(trial)["contact_mm2"]<report["contact_mm2"]
    report["sensitivity"] = sensitivity(F)
    (OUT/"flush-audit.json").write_text(json.dumps(report,indent=2)+"\n")

"""Upright V6 study only. Assembly Z0 is the flat rear datum."""
from math import atan, degrees, pi
from types import SimpleNamespace
import json
from time import perf_counter

import cadquery as cq
from conical import C, build as baseline, cone
from model import ROOT, OUT, disk, spin, box, grip
from check import check_shape

U = SimpleNamespace(**(vars(C) | json.loads(
    (ROOT/"packages/defaults/research/v6-upright.json").read_text())))


def build(p):
    d = p.depth-p.endGap
    mouth = p.opening/2
    foot = p.floor/2 + (mouth-p.floor/2)*p.endGap/p.depth-p.clearance
    lip = mouth+p.bearingWidth
    bevel = p.seatR-lip
    top = p.plate-p.bearingRise-bevel
    if min(top,bevel,p.rimClearance,p.bearingWidth,d)<=0 or mouth-p.rimClearance-foot>d:
        raise ValueError("Check flange and skirt slopes")
    skirt = cone(foot,mouth-p.rimClearance,-d,d)
    # Vertical starter band separates the seat step from the first sloping course.
    flange = disk(lip,0,p.bearingRise).fuse(
        cone(lip,p.seatR,p.bearingRise,bevel),disk(p.seatR,p.plate-top,top))
    return finish_handle(p,skirt.fuse(flange))


def finish_handle(p,blank):
    """Shared socket, grip and roof for the upright and concealed-seat studies."""
    d = p.depth-p.endGap
    upper = grip(p)
    r = p.bossD/2
    limit = r+p.clearance
    w = p.flats/2+p.clearance
    lead = p.leadIn
    if not 0 < lead < d or not 0 < p.bridgeD/2 < limit:
        raise ValueError("Check lead-in and socket roof")
    # Flare only the bed end of the keyed entry. Preserve the two capture sectors.
    outline = [(-w-lead,-d),(w+lead,-d),(w,-d+lead),(w,p.roofGap),
               (-w,p.roofGap),(-w,-d+lead)]
    flat = cq.Workplane("YZ").polyline(outline).close().extrude(limit+lead+1,both=True).val()
    entry = cone(limit+lead,limit,-d,lead).fuse(
        disk(limit,-d+lead,d-lead+p.roofGap)).intersect(flat)
    capture = cone(p.rootD/2,r,-p.depth,p.depth)
    roof = cone(limit,p.bridgeD/2,p.roofGap,limit-p.bridgeD/2)
    socket = capture.fuse(entry,disk(limit,0,p.roofGap),roof).clean()
    handle = blank.fuse(upper).cut(socket).clean()
    return handle,upper,roof


def verify(p):
    start = perf_counter()
    stamp,old,_ = baseline(C)
    h,upper,roof = build(p)
    result = check_shape(h)
    d = p.depth-p.endGap
    planar = [f for f in h.Faces() if f.geomType()=="PLANE"]
    def area(z,normal):
        return sum(f.Area() for f in planar if abs(f.Center().z-z)<1e-6
                   and normal*f.normalAt().z>.999)
    bed = area(-d,-1)
    land = pi*((p.opening/2+p.bearingWidth)**2-(p.opening/2)**2)
    assert bed>0 and abs(area(0,-1)-pi*((p.opening/2+p.bearingWidth)**2-
                                       (p.opening/2-p.rimClearance)**2))<1e-5
    roof_z = p.roofGap+p.bossD/2+p.clearance-p.bridgeD/2
    assert abs(area(roof_z,-1)-pi*(p.bridgeD/2)**2)<1e-5
    # No other horizontal ceilings or downward steps.
    for f in planar:
        if f.normalAt().z<-.999:
            assert min(abs(f.Center().z-z) for z in (-d,0,roof_z))<1e-6
    for a in (0,15,30,45,60,75,90,180,270):
        assert stamp.intersect(spin(h,a)).Volume()<1e-6
    for z in (.05,.5,1,1.5,2,p.depth):
        assert stamp.intersect(spin(h,p.insert).translate((0,0,z))).Volume()<1e-6
    for a in (0,90,180,270):
        assert stamp.intersect(spin(h,a).translate((0,0,.05))).Volume()>1e-6
    bore = cq.Solid.makeCylinder(p.hole/2,2*p.hub,(0,-p.hub,p.plate+p.height/2),(0,1,0))
    assert h.intersect(bore).Volume()<1e-6
    # Distance to the outside grip skin, excluding its buried mounting face.
    skin = [f for f in upper.Faces() if f.Center().z>p.plate+1e-6]
    ligament = min(roof.distance(f) for f in skin)
    print("roof to grip skin",ligament,flush=True)
    assert min(ligament,p.plate-p.roofGap)>1.2
    def width(z):
        line = cq.Edge.makeLine((0,-10,z),(0,10,z))
        return sum(e.Length() for e in h.intersect(line).Edges())
    assert abs(width(p.plate+p.shoulder)-2*p.neck)<1e-5
    foot = p.floor/2+(p.opening-p.floor)*p.endGap/(2*p.depth)-p.clearance
    # Use the exact bed and crown planes. A tessellated bounding box includes padding.
    height = max(f.Center().z for f in planar)-min(f.Center().z for f in planar)
    assert abs(height-(d+p.plate+p.height))<1e-6
    result.update(old_mm3=old.Volume(),height_mm=round(height,6),
                  grip_neck_mm=2*p.neck,bed_mm2=bed,seat_mm2=land,
                  seat_step_mm=p.bearingWidth+p.rimClearance,
                  skirt_from_vertical_deg=degrees(atan((p.opening/2-p.rimClearance-foot)/d)),
                  terminal_bridge_mm=p.bridgeD,roof_to_grip_mm=ligament,
                  roof_to_hole_mm=roof.distance(bore),seconds=perf_counter()-start)
    return result


if __name__=="__main__":
    report = verify(U)
    trial = SimpleNamespace(**(vars(U)|dict(bridgeD=3.6,leadIn=.15)))
    assert build(trial)[0].isValid()
    print(report)
    (OUT/"upright-audit.json").write_text(json.dumps(report,indent=2)+"\n")

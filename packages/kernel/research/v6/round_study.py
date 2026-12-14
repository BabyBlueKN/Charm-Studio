"""Round double-flat study, design only. No print exports."""
from math import sqrt
from model import *
from check import check_shape
import draw as d

Q = SimpleNamespace(**(vars(P) | json.loads((ROOT/"packages/defaults/research/v6-round.json").read_text())))


def cone(r,R,z,h):
    return cq.Solid.makeCone(r,R,h,(0,0,z))


def parts(q):
    a = q.bossD/2
    b = q.flats/2
    w = b+q.clearance
    t = q.stopHalfWidth
    l = sqrt(2)*w-t
    assert q.insert==45 and 0<t<l and l*l+t*t<a*a
    head = disk(a,-q.head,q.head).intersect(box(-a-1,a+1,-b,b,-q.head,0))
    neck = cone(q.waistBottom/2,b,-q.depth,q.depth-q.head)
    key = box(-l,l,-t,t,-q.depth,-q.head)
    boss = head.fuse(neck,key).clean()
    r,R = q.floor/2,q.opening/2
    m = q.coupon/2
    stamp = box(-m,m,-m,m,-q.back,0).cut(cone(r,R,-q.depth,q.depth))
    stamp = stamp.fuse(spin(boss,q.insert)).clean()
    length = q.depth-q.endGap
    skirt = cone(r+(R-r)*q.endGap/q.depth-q.clearance,R-q.clearance,-length,length)
    # Put one tangent on the same build plane as the V5.1 grip edge.
    flange = disk(q.seatR,0,q.plate).cut(box(-2*q.seatR,-q.hub,-10,10,-1,q.plate+1))
    upper = grip(q).intersect(disk(q.seatR,0,q.plate+q.height+1))
    raw = skirt.fuse(flange,upper).clean()
    # The through-entry and both flat lands are milled virtually from the same datum.
    limit = a+q.clearance
    slot = disk(limit,-q.depth,q.depth+q.roofGap).intersect(
        box(-limit-1,limit+1,-w,w,-q.depth,1+q.roofGap))
    x,y = q.land,q.rampEnd
    z = -q.head
    path = [(-limit-1,z-q.rise),(-y,z-q.rise),(-x,z),(x,z),
            (y,z-q.rise),(limit+1,z-q.rise),(limit+1,1),(-limit-1,1)]
    profile = cq.Workplane("XZ").polyline(path).close().extrude(2*limit,both=True).val()
    chamber = disk(limit,-q.depth,q.depth+q.roofGap).intersect(profile)
    h = raw.cut(slot.fuse(chamber).clean()).clean()
    return stamp,h,head


def study(q,s,h,head):
    out = {"round_stamp":check_shape(s),"round_handle":check_shape(h)}
    w = q.flats/2+q.clearance
    t = q.stopHalfWidth
    l = sqrt(2)*w-t
    # Continuous bound: circular chamber contains the head. Its floor never rises
    # above the head underside. Only the neck and stop bar cross the entry throat.
    out["samples"] = 0
    for index in [0,90,180,270]:
        for path in [range(181),range(180,-1,-1)]:
            for i in path:
                a = radians(i/4)
                gap = w-max(q.flats/2,l*sin(a)+t*cos(a))
                assert gap>=-1e-8
                out["samples"] += 1
    def common(a,dz=0):
        return s.intersect(spin(h,a).translate((0,0,dz))).Volume()
    for a in [0,15,30,45,60,75,90,180,270]:
        assert common(a)<1e-6
    for z in [.05,.5,1,1.5,2,2.4]:
        assert common(45,z)<1e-6
    for a,sign in [(0,-1),(90,1)]:
        assert common(a,0.05)>1e-5 and common(a+sign*.25)>1e-7
    out["bearing_mm2"] = {}
    for c in [.1,.15,.2,.25]:
        w = q.flats/2+c
        cap = spin(head,45).cut(box(-5,5,-w,w,-2,1))
        flat = cap.intersect(box(-q.land,q.land,-5,5,-2,1))
        out["bearing_mm2"][c] = dict(captured=cap.Volume()/q.head,flat=flat.Volume()/q.head)
    out["stop_half_length"] = l
    out["socket_min_lip"] = q.depth-q.endGap-q.head-q.rise
    out["floor"] = q.back-q.depth
    (OUT/"round-audit.json").write_text(json.dumps(out,indent=2)+"\n")
    print(out,flush=True)


def sheets(q,s,h):
    pla = (s,d.PLA)
    pet = (h,d.PET)
    d.page("R1","Circular seat   /   one entry, two finishes",
           "Rear view. Insert along the 45° diagonal. Return to that diagonal to remove. Reverse retention remains open.")
    d.panel(0,"01    Stamp   /   20 × 20 test piece","Ø14.70 mouth tapers to Ø10.20. Ø6 head, 4 across flats.",[pla],(.4,-1,1.15),40,(0,0,-1))
    d.panel(1,"02    Handle   /   matching socket","Ø17.60 flange with print flat. Ø6.40 internal chamber.",[pet],(.6,-1,-1.8),36,(0,0,2))
    d.panel(2,"03    Clockwise 45°   /   horizontal","The long axis of the grip follows artwork X.",[pla,pet],d.TOP,40,O)
    d.panel(3,"04    Counterclockwise 45°   /   vertical","Same parts. Both directions have a hard end stop.",[pla,(spin(h,90),d.PET)],d.TOP,40,O)
    d.save("round")
    d.page("R2","Inside the mount   /   double-flat head",
           "The enlarged head traps the handle axially. A tapered waist and two short ribs sit below the head. CAD nominal only.")
    d.panel(0,"Entry   /   grip at 45°","Align the two flats before lowering.",[pla,(spin(h,45).translate((0,0,6)),d.PET)],d.ISO,54,(0,0,8))
    d.panel(1,"Seated   /   horizontal","Outer seat tangent to the print flat. Grip rises 15.",[pla,pet],d.ISO,44,(0,0,5))
    cut = [(d.section(s),d.PLA),(d.section(h),d.PET)]
    d.panel(2,"Section   /   X = 0","0.30 roof relief, 0.16 floor relief, 1.60 backing.",cut,d.SIDE,22,(0,0,-.5))
    d.panel(3,"Detail   /   head over the catch","The socket lip reaches the head at the flat cam land.",cut,d.SIDE,7,(0,2,-1))
    d.save("round-section")


if __name__=="__main__":
    s,h,head = parts(Q)
    study(Q,s,h,head)
    sheets(Q,s,h)

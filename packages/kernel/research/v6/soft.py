"""Compliant jaw study. Research geometry only."""
from round_study import Q, cone, sqrt
from model import *
from check import check_shape
import draw as d
import numpy as np

F = SimpleNamespace(**(vars(Q)|json.loads((ROOT/"packages/defaults/research/v6-soft.json").read_text())))


def ball(x,y,z,r):
    return cq.Solid.makeSphere(r,(x,y,z),dir=(1,0,0),angleDegrees1=-90)


def build(p,stroke=0):
    if p.back-p.depth < 1.50:
        raise ValueError("V6 requires at least 1.50 mm of continuous backing")
    a,b,c = p.bossD/2,p.flats/2,p.clearance
    m = p.coupon/2
    s = box(-m,m,-m,m,-p.back,0).cut(cone(p.floor/2,p.opening/2,-p.depth,p.depth))
    cap = disk(a,-p.head,p.head).intersect(box(-a-1,a+1,-b,b,-p.head,0))
    cap = cq.Workplane(obj=cap).edges("|Z").fillet(p.rounding).val()
    cap = spin(cap,p.insert)
    z = -p.head
    pocket = ball(0,p.buttonAt,z+p.drop-p.pocketR,p.pocketR)
    cap = cap.cut(*(spin(pocket,t) for t in range(0,360,90)))
    neck = cone(p.waistBottom/2,b,-p.depth,p.depth-p.head)
    stop = disk(p.stopR,-p.depth,p.depth-p.head).translate((p.stopOffset,0,0))
    s = s.fuse(cap,neck,spin(stop,p.insert),spin(stop,p.insert+180)).clean()

    length = p.depth-p.endGap
    skirt = cone(p.floor/2+(p.opening-p.floor)*p.endGap/(2*p.depth)-c,
                 p.opening/2-c,-length,length)
    base = skirt.fuse(disk(p.seatR,0,p.plate)).cut(
        disk(p.chamber,-p.depth,p.depth+p.roofGap))
    upper = grip(p).intersect(disk(p.seatR,0,p.height+p.plate+1))
    # A rigid translation of the contact regions bounds floor clearance. No elastic solve.
    y = b+c
    top = z-p.jawRelief
    r = p.jawWidth/2
    bar = box(-p.chamber,p.chamber,y,y+2*r,-length,top)
    nose = ball(0,p.buttonAt,z+p.preload+p.drop-p.buttonR,p.buttonR)
    pad = bar.fuse(nose.intersect(box(-2,2,y,y+2*r,top-.1,1))).clean()
    pad = pad.intersect(disk(p.chamber,-p.depth,p.depth)).translate((0,0,-stroke))
    h = base.fuse(upper,pad,spin(pad,180)).clean()
    return s,h,pad,cap


def sweep(p):
    # Evaluate contact between a spherical pad and the underside of the relieved cap.
    # Sample cap underside in the pad footprint. The flat underside sets
    # a conservative upper bound independent of angular sampling.
    a,b,r = p.bossD/2,p.flats/2,p.rounding
    f = np.sqrt((a-r)**2-(b-r)**2)
    x,y = np.mgrid[-1:1.001:.01,p.flats/2+p.clearance:p.flats/2+p.clearance+p.jawWidth:.01]
    nose = p.preload+p.drop-p.buttonR+np.sqrt(np.maximum(0,p.buttonR**2-x*x-(y-p.buttonAt)**2))
    rows = []
    for i in range(181):
        alpha = np.deg2rad(i*.25)
        X,Y = abs(x*np.cos(alpha)+y*np.sin(alpha)),abs(y*np.cos(alpha)-x*np.sin(alpha))
        inside = (X*X+Y*Y<=a*a)&(Y<=b)&((X<=f)|(Y<=b-r)|((X-f)**2+(Y-b+r)**2<=r*r))
        u,v = (X+Y)/sqrt(2),abs(X-Y)/sqrt(2)
        clearance = np.maximum(0,p.drop-p.pocketR+np.sqrt(np.maximum(0,p.pocketR**2-(u-p.buttonAt)**2-v*v)))
        rows.append(max(0.,float(np.max(np.where(inside,nose-clearance,0)))))
    return rows


def audit(p):
    s,h,pad,cap = build(p)
    results = {"stamp":check_shape(s),"handle":check_shape(h)}
    floor = min(f.Center().z for f in s.Faces() if f.geomType()=="PLANE"
                and f.normalAt().z > .999)
    rear = max(f.Center().z for f in cap.Faces() if f.geomType()=="PLANE")
    base = min(f.Center().z for f in s.Faces() if f.geomType()=="PLANE")
    assert np.allclose([rear-base,-floor,rear-floor,floor-base],
                       [4,2.5,2.5,1.5],atol=1e-6,rtol=0), (rear,base,floor)
    results["section_mm"] = dict(back=round(rear-base,5),depth=round(-floor,5),
                                 boss=round(rear-floor,5),web=round(floor-base,5))
    rows = sweep(p)
    for angle in [0,10,20,30,35,40,45,50,60,70,80,90]:
        delta = rows[round(abs(angle-45)*4)]
        assert s.intersect(spin(pad.translate((0,0,-delta-.01)),angle)).Volume()<1e-7,angle
    for dz in [0,.5,1,1.5,2,p.depth]:
        assert s.intersect(spin(h,45).translate((0,0,dz))).Volume()<1e-6
    assert s.intersect(h).Volume()>1e-5
    settled = build(p,p.preload)[1]
    stop = np.degrees(np.arcsin((p.flats/2+p.clearance-p.stopR)/p.stopOffset))
    assert 45 < stop < 48
    results["stop_turn_deg"] = stop
    for sign in [-1,1]:
        assert s.intersect(spin(pad.translate((0,0,-p.preload-p.drop)),45+sign*(stop+.25))).Volume()>1e-7
    for angle in [0,90,180,270]:
        assert s.intersect(spin(settled,angle)).Volume()<1e-6
        assert s.intersect(spin(settled,angle).translate((0,0,.05))).Volume()>1e-6
    results["turn_deg_to_required_stroke_mm"] = {str(i/4):round(v,5) for i,v in enumerate(rows)}
    results["peak"] = max(rows)
    results["floor_reserve"] = p.endGap-max(rows)
    # Pair of fixed-ended rectangular beams with central point loads.
    L = 2*sqrt(p.chamber**2-(p.flats/2+p.clearance+p.jawWidth/2)**2)
    thickness = p.depth-p.endGap-p.head-p.jawRelief
    results["span_mm"] = L
    results["cases"] = []
    for E in [800,1500,2000]:
        k = 32*E*p.jawWidth*thickness**3/L**3
        for error in [-.08,0,.08]:
            disp = np.maximum(0,np.array(rows[np.argmax(rows):])+error)
            results["cases"].append(dict(modulus_MPa=E,error_mm=error,
                clamp_N=k*disp[-1],lift_6N_mm=max(0.,6/k-disp[-1]),
                peak_MPa=12*E*thickness*disp[0]/L**2,
                reverse_Nmm=max(-np.diff(.5*k*disp**2)/np.deg2rad(.25))))
    print(results["stamp"],results["handle"],max(rows),rows[-1],flush=True)
    (OUT/"soft-audit.json").write_text(json.dumps(results,indent=2)+"\n")
    return s,h,settled


if __name__=="__main__":
    s,h,k = audit(F)
    d.page("S1","Rounded spring catches   /   circular mount",
           "Two PETG leaves flex beneath the head. The grip enters at 45° and settles into a shallow seat in either direction.")
    d.panel(0,"01   Round the head","Ø8.4 across the crown. Two rounded stops under the head.",[(s,d.PLA)],(.5,-1,1),48,(0,0,-1))
    d.panel(1,"02   Leave room to flex","Two opposed spring bridges inside the handle.",[(h,d.PET)],(.3,-.6,-1.7),46,O)
    d.panel(2,"03   Align and insert","The 6.00 opening clears the 5.40 head across its flats.",[(s,d.PLA),(spin(h,45).translate((0,0,5)),d.PET)],d.ISO,62,(0,0,7))
    d.panel(3,"04   Turn to horizontal or vertical","Nominal seat shown. Spring travel is prescribed.",[(s,d.PLA),(k,d.PET)],d.ISO,55,(0,0,6))
    d.save("soft")
    d.page("S2","Where the fit comes from",
           "Section views show equivalent pad travel only. Actual bending, feel and print quality have not been verified.")
    d.panel(0,"Head from below   /   isolated","Four shallow seats at quarter turns.",[(build(F)[3],d.PLA)],(.4,-.6,-1),13,(0,0,-.4))
    d.panel(1,"Socket   /   from below","Two broad bridges carry the rounded pads.",[(h,d.PET)],(0,0,-1),33,O)
    for i,(a,u,title) in enumerate([(45,0,"Entry"),(0,F.preload,"Seated")]):
        handle = spin(h,a) if i==0 else k
        d.panel(i+2,title+"   /   section",f"Backing {F.back:.2f}   /   recess {F.depth:.2f}   /   remaining {F.back-F.depth:.2f} mm",
                [(d.section(spin(s,-a)),d.PLA),(d.section(spin(handle,-a)),d.PET)],d.SIDE,12,(0,0,-1))
    d.save("soft-section")

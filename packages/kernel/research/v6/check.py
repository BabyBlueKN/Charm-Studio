"""Analytic support function of a rotating annular toe plus OCCT cross-checks."""
from model import *
from math import degrees, asin, pi
from OCP.BOPAlgo import BOPAlgo_ArgumentAnalyzer
from OCP.BRepBuilderAPI import BRepBuilderAPI_NurbsConvert
import numpy as np
import trimesh
import csv
import time
from itertools import product


def displacement(p, angle):
    # Lip exists only outside the stem slot and beyond the insertion window.
    lo = angle-p.halfAngle
    hi = min(angle+p.halfAngle,p.turn-p.halfAngle-p.entryExtra)
    if lo >= hi:
        return 0.
    xs = [-r*sin(radians(a)) for a in [lo,hi] for r in
          [p.stem+p.clearance,p.stem+p.projection]]
    x,d = zip(*ramp(p))
    return max(0.,float(np.interp(np.clip(x[1],min(xs),max(xs)),x,d))-p.throat)


def check_shape(s):
    assert s.isValid() and len(s.Solids()) == len(s.Shells()) == 1 and s.Volume()>0
    test = BOPAlgo_ArgumentAnalyzer()
    # OCCT 7.9 aborts the SI operation on the mixed grip surface representation.
    test.SetShape1(BRepBuilderAPI_NurbsConvert(s.wrapped,True).Shape()
                   if s.BoundingBox().zmax>P.plate+1 else s.wrapped)
    test.SelfInterMode = True
    test.Perform()
    assert not test.HasErrors() and not test.HasFaulty()
    v,f = s.tessellate(.005,.08)
    m = trimesh.Trimesh([a.toTuple() for a in v],f)
    assert m.is_volume and m.is_watertight and m.is_winding_consistent
    assert np.bincount(m.edges_unique_inverse).min()==np.bincount(m.edges_unique_inverse).max()==2
    return dict(volume_mm3=round(s.Volume(),4),faces=len(s.Faces()),triangles=len(m.faces),
                minimum_triangle_mm2=float(m.area_faces.min()))


def paths(p,s):
    assert p.indices == [0,90,180,270] and p.turn+2*p.halfAngle+2*p.entryExtra<90
    assert p.back-max(p.depth,p.bossH)>=1.5 and p.inner>p.moat
    assert p.inner*cos(radians(p.halfAngle))>p.hub+p.slot
    assert p.bossH-p.tipGap<=p.depth and p.pilot<p.moat
    a = p.halfAngle
    R = p.stem+p.projection
    crest = ramp(p)[1][0]
    # Include the two breaks of the reverse flank and window crossing explicitly.
    angles = sorted(set(np.linspace(0,p.turn,int(np.ceil(p.turn*4))+1).tolist()+
                        [degrees(asin(-x/R))-a for x in [p.crestEnd,crest]]+
                        [p.turn-p.entryExtra]))
    rows = []
    for index in p.indices:
        for direction in ["install","remove"]:
            seq = angles[::-1] if direction=="install" else angles
            for t in seq:
                u = displacement(p,t)
                gap = p.depth-p.throat-p.toe-u
                assert gap>0 and u<p.relief
                rows.append([index,direction,index+t,u,gap])
    with (OUT/"motion.csv").open("w",newline="") as f:
        w = csv.writer(f)
        w.writerow(["index_deg","direction","angle_deg","foot_down_mm","floor_gap_mm"])
        w.writerows(rows)
    assert abs(displacement(p,0)-p.preload)<1e-7 and displacement(p,p.turn)==0
    # Exact solid intersections, including lift into the open window, and a forbidden overrun.
    for t in [0, .25, 1, 2, 9, 19, 30, 40, 43.25, p.turn]:
        u = displacement(p,t)
        vol = s.intersect(spin(foot(p,u),t)).Volume()
        assert vol<1e-6,(t,u,vol)
    for t in [0,90]:
        for dz in [0,.5,1,1.5,2]:
            assert s.intersect(spin(foot(p),p.turn+t).translate((0,0,dz))).Volume()<1e-6
        assert s.intersect(spin(foot(p,p.preload),t-.25)).Volume()>1e-4
        assert s.intersect(spin(foot(p),t)).Volume()>1e-4
    assert s.intersect(handle(p,False,p.preload)).Volume()<1e-6
    return dict(samples=len(rows),peak_mm=max(x[3] for x in rows),
                minimum_floor_mm=min(x[4] for x in rows),
                free_reverse_deg=angles[1],entry_side_mm=p.inner*sin(radians(p.entryExtra)))


def variants(p):
    with (OUT/"screen.csv").open("w",newline="") as f:
        w = csv.writer(f)
        w.writerow(["radial","travel","preload","detent","turn_deg","half_width_deg",
                    "toe","taper_deg","radial_low","entry_relief","floor_low","locked_low",
                    "reverse_dead_deg","peak_stress_MPa","flags"])
        for c,t,u,d,a,b,h,k in product([.1,.15,.2,.25],[.1,.15,.2,.25,.32],[.08,.1,.14],
                                        [.06,.1],[30,40,45],[8,9,10],[.88,.96],[0,5,15]):
            low = c-.16-(p.bossH-p.tipGap)*np.tan(radians(k))
            relief = t-u-d
            floor = p.depth-p.throat-u-d-h-.16
            dead = degrees(asin(-p.crestEnd/(p.stem+p.projection)))-b
            stress = 1.6*1.5*1500*(p.plate-p.relief)*(u+d+.08)/p.root**2
            flags = [label for value,label in [(low,"bind"),(relief,"entry"),(floor,"floor"),
                     (u-.08-.04,"slack"),(dead,"on-flank"),(1-dead,"lash"),
                     ((p.stem+c)*sin(radians(a-b-p.entryExtra))+p.start,"short-ramp"),
                     (25-stress,"stress")] if value<0]
            w.writerow([c,t,u,d,a,b,h,k,low,relief,floor,u-.12,dead,stress," ".join(flags)])


if __name__=="__main__":
    start = time.monotonic()
    report = {}
    for name in ["Handle_V5","Boss_6mm_coupon"]:
        m = trimesh.load(ROOT/f"reference/charm-cookie-cutter/R23.5/{name}.stl")
        assert m.is_volume
        report[name] = [m.volume,len(m.faces)]
    s = stamp(P)
    blank = box(-18,18,-18,18,-4,0)
    assert not any(compatibility(P,blank).values())
    assert all(compatibility(P,box(-14,14,-14,14,-4,0)).values())
    assert all(compatibility(P,blank,[box(14,18,-1.9,1.9,-2.05,0)]).values())
    assert all(compatibility(P,blank.cut(disk(2,-4,1))).values())
    base,slide = split(P)
    for x in [0,1,5,10,15,20]:
        assert base.intersect(slide.translate((x,x,0))).Volume()<1e-6
    for key,obj in [("stamp",s),("handle",handle(P)),("button",handle(P,False)),
                    ("base",base),("slide",slide)]:
        report[key] = check_shape(obj)
        print(key,report[key],flush=True)
    report["motion"] = paths(P,s)
    trial = SimpleNamespace(**(vars(P)|dict(count=2,clearance=.25,preload=.08)))
    assert handle(trial).isValid() and stamp(trial).isValid()
    variants(P)
    report["seconds"] = round(time.monotonic()-start,2)
    print(report)
    (OUT/"audit.json").write_text(json.dumps(report,indent=2)+"\n")

"""Tolerance, indexed seating, bending and release checks. No print outputs."""
from math import pi,hypot
from time import perf_counter
import csv
from click_fit import stamp, body, spring, spin, assembly, cq
from check import check_shape
from click_motion import P, OUT, json, np, screen, stroke, radius


def seat_area(s,h):
    def plane(part,sign):
        return max((f for f in part.Faces() if f.geomType()=="PLANE"
                    and sign*f.normalAt().z>.99 and abs(f.Center().z)<1e-6),key=lambda f:f.Area())
    return plane(s,1).intersect(plane(h,-1)).Area()


def check(p):
    start = perf_counter()
    assert p.back-p.depth>=1.5 and p.springTop<p.ceiling-p.vault
    s,_ = stamp(p)
    core = body(p)
    h = assembly(core,p,0.)
    k = assembly(core,p,p.bias)
    data = {name:check_shape(part) for name,part in [('stamp',s),('free',h),('seated_proxy',k)]}
    data["unflexed_overlap_mm3"] = s.intersect(h).Volume()
    assert data["unflexed_overlap_mm3"]>0
    bore = cq.Solid.makeCylinder(p.hole/2,2*p.hub,(0,-p.hub,p.plate+p.height/2),(0,1,0))
    assert h.intersect(bore).Volume()<1e-6
    data["wall_at_corner_mm"] = p.floor/2-p.footGap-hypot(p.halfSpan-p.corner,p.channelEnd-p.corner)-p.corner
    data["channel_closure_mm"] = p.channelEnd-p.channelY-2*p.vault
    stop = p.channelEnd-p.springY-p.springWidth
    data["spring_limit_mm"] = stop
    assert core.intersect(spring(p,stop+.03)).Volume()>1e-5
    assert core.intersect(spring(p,stop-.01)).Volume()<1e-6
    data["bed_mm2"] = sum(f.Area() for f in h.Faces() if f.geomType()=="PLANE"
                      and abs(f.Center().z+p.depth-p.endGap)<1e-6 and f.normalAt().z<-.99)
    assert data["wall_at_corner_mm"]>1
    assert data["bed_mm2"]>0
    for angle in [0,90,180,270]:
        assert s.intersect(spin(k,angle)).Volume()<1e-6
        assert s.intersect(spin(k,angle).translate((0,0,.05))).Volume()>1e-6
    cases = []
    tracks = {}
    for error in [-.10,0.,.10]:
        ss,post = stamp(p,error)
        u,result = screen(p,error)
        tracks[error] = u
        assert max(u)<stop
        # Even at the sidewall limit a straight lift crosses solid material.
        assert post.intersect(spring(p,stop).translate((0,0,1))).Volume()>1e-4
        assert abs(u[-1]-p.bias-error)<1e-6
        # Full handle entry and seated check. Boss and mouth errors are independent.
        moving = assembly(core,p,u[-1])
        assert ss.intersect(moving).Volume()<1e-6
        assert ss.intersect(spin(h,45)).Volume()<1e-6
        for e in [-.1,0,.1]:
            seat,_ = stamp(p,error,e)
            assert seat.intersect(moving).Volume()<1e-6
            area = seat_area(seat,k)
            assert abs(area-pi*((p.opening/2+p.land)**2-(p.opening/2+e)**2))<1e-5
            cases.append(dict(boss_error=error,mouth_error=e,seat_area=area,seat_width=p.land-e,
                              side_gap=p.outerGap+e,**result))
        print(error,result,flush=True)
        # Check the moving pad just clear of tangency, and that a smaller
        # displacement would actually intersect. Mirror symmetry covers both pads.
        for i in [0,140,int(np.argmax(u)),172,180]:
            assert ss.intersect(spin(spring(p,u[i]+.003),45-i/4)).Volume()<1e-6
            if u[i]>.03:
                assert ss.intersect(spin(spring(p,u[i]-.02),45-i/4)).Volume()>1e-7
        assert core.intersect(spring(p,max(u))).Volume()<1e-6
    data["combined_cases"] = cases
    data["modulus_limits"] = [screen(p,e,E)[1] for e in [-.1,0,.1] for E in [800,2000]]
    # Refine the escape peak. Bracket dry friction as a sensitivity, with
    # no friction credit for resistance to unintended release.
    data["release"] = []
    for error in tracks:
        sample = np.array([stroke(p,t,error,n=501) for t in np.linspace(37,45,161)])
        k = cases[0]["stiffness_pair"]
        torque = -np.diff(.5*k*sample**2)/np.deg2rad(.05)
        slope = (p.bossD-p.rootD)/(2*p.depth)
        friction = k*sample[:-1]*(slope*(p.opening+p.land)/2
                                  +hypot(1,slope)*radius(p.pointZ,p))
        data["release"].append(dict(error_mm=error,
                                    torque_Nmm={str(mu):max(torque+mu*friction)
                                                for mu in [0,.1,.2,.3]}))
    startpose = spin(h,45)
    for z in [.05,.5,1,1.5,2,p.depth]:
        assert s.intersect(startpose.translate((0,0,z))).Volume()<1e-6
    for a in [0,5,15,25,32,37.5,40,42.5]:
        d = tracks[0][int(4*a)]
        proxy = assembly(core,p,d+.003 if d else 0.)
        assert s.intersect(spin(proxy,45+a)).Volume()<1e-6
        assert s.intersect(spin(proxy,45-a)).Volume()<1e-6
    with (OUT/"click-motion.csv").open("w",newline="") as fp:
        writer = csv.writer(fp)
        writer.writerow(["index_deg","action","artwork_angle_deg","loose_mm","nominal_mm","tight_mm"])
        for index in [0,90,180,270]:
            sign = 1 if index%180==0 else -1
            for direction in ["install","release"]:
                for i in (range(181) if direction=="install" else range(180,-1,-1)):
                    writer.writerow([index,direction,index+sign*(45-i/4),*[round(row[i],6) for row in tracks.values()]])
    data["elapsed_s"] = round(perf_counter()-start,2)
    return data


if __name__=="__main__":
    data = check(P)
    (OUT/"click-audit.json").write_text(json.dumps(data,indent=2)+"\n")
    print(data["elapsed_s"])

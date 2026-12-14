"""Offline OCCT study only. Rear datum Z=0. +Y is up on readable artwork."""
import json
from pathlib import Path
from types import SimpleNamespace
from math import radians, sin, cos
import cadquery as cq

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / "docs/research/v6"
OUT.mkdir(parents=True, exist_ok=True)
P = SimpleNamespace(**json.loads((ROOT/"packages/defaults/research/v6.json").read_text()))
Z = (0,0,1)
O = (0,0,0)


def spin(s, a):
    return s.rotate(O,Z,a)


def box(x, X, y, Y, z, H):
    return cq.Solid.makeBox(X-x,Y-y,H-z,(x,y,z))


def disk(r,z,h):
    return cq.Solid.makeCylinder(r,h,(0,0,z))


def sector(r,R,a,b,z,h):
    def xy(t,u):
        return -t*sin(radians(u)), t*cos(radians(u))
    mid = (a+b)/2
    return (cq.Workplane("XY",origin=(0,0,z)).moveTo(*xy(r,a)).lineTo(*xy(R,a))
            .threePointArc(xy(R,mid),xy(R,b)).lineTo(*xy(r,b))
            .threePointArc(xy(r,mid),xy(r,a)).close().extrude(h).val())


def ramp(p):
    # x increases clockwise. A short reverse flank leads onto the locking land.
    d = p.throat+p.preload
    return [(p.start,d+p.detent-p.travel),(p.crestEnd-p.reverseRun,d+p.detent),
            (p.crestEnd,d)]


def track(p):
    a, c = p.halfAngle, p.clearance
    low, high = p.inner-c, p.stem+p.projection+c
    b = p.turn+a+p.entryExtra
    def cut(r,R,A,B):
        return sector(r,R,A,B,-p.depth,p.depth+1)
    window = cut(low,high,p.turn-a-p.entryExtra,b)
    slot = cut(low,p.stem+c,-a,b)
    profile = ramp(p)
    points = [(-high,-p.depth-1),(-high,-profile[0][1])]
    points += [(x,-d) for x,d in profile]+[(high,-profile[-1][1]),(high,-p.depth-1)]
    tool = cq.Workplane("XZ").polyline(points).close().extrude(-high-1).val()
    return window.fuse(slot,cut(low,high,-a,b).intersect(tool)).clean()


def stamp(p):
    m = p.coupon/2
    s = box(-m,m,-m,m,-p.back,0)
    recess = disk(p.moat,-p.bossH,p.bossH+1).cut(disk(p.bossD/2,-p.bossH-1,p.bossH+2))
    t = track(p)
    return s.cut(recess,*(spin(t,a) for a in range(0,360,90))).clean()


def grip(p):
    h,n,s,t,w = p.height,p.neck,p.shoulder,p.crown,p.hub
    c,d = p.controls
    u,v = getattr(p,"upperStation",(1.725,7.5))
    f = (cq.Workplane("YZ",origin=(-w,0,p.plate)).moveTo(-w,0).lineTo(w,0)
         .bezier([c,d,(n,s)],includeCurrent=True)
         .spline([(u,v),(2.185,12.5),(t,h-.5)], tangents=[(0,1),(0,1)],includeCurrent=True)
         .radiusArc((t-.5,h),-.5).lineTo(-t+.5,h).radiusArc((-t,h-.5),-.5)
         .spline([(-2.185,12.5),(-u,v),(-n,s)], tangents=[(0,-1),(0,-1)],includeCurrent=True)
         .bezier([(-d[0],d[1]),(-c[0],c[1]),(-w,0)],includeCurrent=True)
         .close().extrude(2*w).val())
    return f.cut(cq.Solid.makeCylinder(p.hole/2,2*w,(0,-w,p.plate+h/2),(0,1,0)))


def arm(p):
    w,r,l = p.hub,p.rim,p.root
    y = w+p.slot
    a = box(-r,-l,p.web,r,0,p.plate).fuse(
        box(-r,-w+1,p.web,w,0,p.plate),
        box(-l,p.end,y,r,p.relief,p.plate)).clean()
    # Blend the tensile side of the cantilever root into the anchor.
    edges = [e for e in a.Edges() if abs(e.Center().x+l)<1e-5 and
             abs(e.Center().z-p.relief)<1e-5 and e.Length()>2]
    return a.fillet(min(p.blend,p.relief*.9),edges)


def foot(p,deflection=0):
    a = p.halfAngle
    z = -p.throat-deflection
    return sector(p.inner,p.stem,-a,a,z,p.relief-z+.1).fuse(
        sector(p.inner,p.stem+p.projection,-a,a,z-p.toe,p.toe)).clean()


def handle(p,full=True,deflection=0):
    assert p.count in (2,4)
    w = p.hub
    s = box(-w,w,-w,w,0,p.plate).cut(disk(p.bossD/2+p.clearance,-1,1+p.tipGap))
    h = p.bossH-p.tipGap
    sleeve = disk(p.pilot,-h,h).cut(disk(p.bossD/2+p.clearance,-h-1,h+2))
    sleeve = cq.Workplane(obj=sleeve).edges("<Z").chamfer(p.lead).val()
    base = arm(p)
    s = s.fuse(sleeve,*(spin(base,a) for a in range(0,360,90)))
    toe = foot(p,deflection)
    s = s.fuse(*(spin(toe,i*360/p.count) for i in range(p.count))).clean()
    return s.fuse(grip(p)).clean() if full else s


def compatibility(p, backing, exclusions=()):
    """Conservative mount-local screen. Supply unmounted backing and swept keep-outs."""
    radius = p.rim*2**.5
    envelope = disk(radius,-p.depth,p.depth+p.plate+p.height+p.depth)
    reserve = disk(radius,-p.depth-1.5,p.depth+1.5)
    reasons = []
    if reserve.cut(backing).Volume()>1e-6:
        reasons.append("Backing, recess or artwork violates sweep reserve")
    if any(envelope.distance(obstacle)<1e-6 for obstacle in exclusions):
        reasons.append("Receiver, groove or lever conflicts with sweep reserve")
    return {index:list(reasons) for index in p.indices}


def split(p):
    """Alternative D. Route through the fixed corner, clear of the flexible arm."""
    q = SimpleNamespace(**p.slide)
    w = p.hub

    def rail(female):
        gap = 0 if female else q.side
        depth = q.depth if female else q.depth-q.floor
        wires = []
        for x in [-w+q.endWall+gap,2*p.rim if female else w-q.endWall]:
            y = q.mouth/2+q.taper*(min(x,w) + w-q.endWall)/(2*w-q.endWall)-gap
            wires.append(cq.Wire.makePolygon([(x,-y,p.plate),(x,y,p.plate),
                         (x,y+depth,p.plate-depth),(x,-y-depth,p.plate-depth)],close=True))
        return spin(cq.Solid.makeLoft(wires,ruled=True),45)
    base = handle(p,False).cut(rail(True)).clean()
    slide = grip(p).translate((0,0,q.sole)).fuse(
        box(-w,w,-w,w,p.plate,p.plate+q.sole),rail(False)).clean()
    return base,slide


if __name__ == "__main__":
    for f in [stamp,handle]:
        s = f(P)
        print(f.__name__,s.Volume(),s.isValid(),len(s.Solids()),len(s.Shells()))

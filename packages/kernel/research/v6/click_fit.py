"""Geometry study only. Z0 rear plane. Angle measured from artwork X."""
from click_motion import radius, tip
from model import disk, spin, cq, box, grip
from round_study import cone


def round_sweep(y,z,r,h,dy):
    circle = cq.Wire.makeCircle(r,(0,y,z),(0,0,1))
    return cq.Solid.extrudeLinear(circle,[],(0,dy,h))


def stamp(p,error=0.,mouth_error=0.):
    d,b = p.depth,p.flats/2+error
    R = p.opening/2+mouth_error
    cut = disk(R,-p.straight,p.straight+1).fuse(
        cone(p.floor/2+mouth_error,R,-d,d-p.straight))
    m = p.coupon/2
    back = box(-m,m,-m,m,-p.back,0).cut(cut)
    root,top = radius(-d,p)+error,radius(0,p)+error
    boss = spin(cone(root,top,-d,d).intersect(box(-top-1,top+1,-b,b,-d,0)),p.insert)
    pocket = round_sweep(root+p.cupR-p.drop,-d,p.cupR,d,top-root)
    boss = boss.cut(*(spin(pocket,i) for i in range(0,360,90))).clean()
    return back.fuse(boss).clean(),boss


def body(p):
    d = p.depth-p.endGap
    mouth = p.opening/2
    r = mouth-p.outerGap
    foot = p.floor/2-p.footGap
    outer = cone(foot,r,-d,d-p.straight).fuse(disk(r,-p.straight,p.straight),
            disk(mouth+p.land,0,p.plate),grip(p)).clean()
    R = p.bossD/2+p.postRelief
    depth = R-p.bridgeD/2
    void = disk(R,-p.depth,p.depth+p.roofGap).fuse(cone(R,p.bridgeD/2,p.roofGap,depth))
    channel = box(-p.halfSpan,p.halfSpan,p.channelY,p.channelEnd,-p.depth,p.ceiling)
    channel = (cq.Workplane(obj=channel).edges("|Z").fillet(p.corner)
               .edges(">Z").chamfer(p.vault).val())
    return outer.cut(void,channel,spin(channel,180)).clean()


def spring(p,u=0.):
    # Prescribed fixed-end beam shape, not nonlinear FEA. Keep end slopes zero.
    L = p.halfSpan
    y,w = p.springY,p.springWidth
    d = p.depth-p.endGap
    wp = cq.Workplane("XY",origin=(0,0,-d)).moveTo(-L,y)
    for t,sign in [(y,1),(y+w,-1)]:
        if sign<0:
            wp = wp.lineTo(L,t)
        wp = wp.bezier([(-sign*L*2/3,t),(-sign*L/3,t+u),(0,t+u)],includeCurrent=True)
        wp = wp.bezier([(sign*L/3,t+u),(sign*L*2/3,t),(sign*L,t)],includeCurrent=True)
    beam = wp.close().extrude(d+p.springTop).val()
    r = p.noseR
    cy = tip(p)+r+u
    # Rounded front, flat web to leaf. The top of the pad retreats at 45 degrees.
    z = p.pointZ
    stop = min(0.,z+(y+u-cy)/p.noseSlope)
    end = cy+(stop-z)*p.noseSlope
    nose = disk(r,-d,d+z).translate((0,cy,0)).fuse(round_sweep(cy,z,r,stop-z,end-cy))
    web = (cq.Workplane("YZ").polyline([(cy,-d),(y+u+w/2,-d),(y+u+w/2,stop),
            (end,stop),(cy,z)]).close().extrude(r,both=True).val())
    return beam.fuse(nose,web).clean()


def assembly(core,p,u):
    pad = spring(p,u)
    return core.fuse(pad,spin(pad,180)).clean()

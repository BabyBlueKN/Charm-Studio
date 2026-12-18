"""Run from study root. CAD mm and mm3 calculated. Error bounds assumed."""
import json
import re
from itertools import product

import cadquery as cq
import trimesh
import lock6 as k
from parts import HERE, HOME, GAP, WALL, V, box, vol, P
from thumb import notch

K, T = k.K, k.T
results = {}


def require(name, value, passed):
    print("PASS" if passed else "FAIL", name, value, flush=True)
    results[name] = value
    if not passed:
        raise AssertionError(name)


def clear(name, pairs):
    distances, overlaps = [], []
    for a,b in pairs:
        distances.append(a.distance(b))
        overlaps.append(vol(a,b))
    require(name, dict(min_mm=min(distances), max_mm3=max(overlaps)), max(overlaps)<1e-7)


def export(name, part):
    b = part.BoundingBox()
    part = part.translate(V(-(b.xmin+b.xmax)/2,-(b.ymin+b.ymax)/2,-b.zmin))
    path = HERE/"coupons"/("coupon25-"+name)
    cq.exporters.export(part,str(path.with_suffix(".step")))
    step = path.with_suffix(".step")
    step.write_text(re.sub(r"(FILE_NAME\('[^']*',)'[^']*'", r"\1'2026-12-18T00:00:00'", step.read_text()), newline="\n")
    stl = str(path.with_suffix(".stl"))
    cq.exporters.export(part,stl,tolerance=.01)
    mesh = trimesh.load(stl)
    require(name+"_one_solid_mesh_mm",[b.xlen,b.ylen,b.zlen],
            part.isValid() and len(part.Solids())==1 and mesh.is_volume
            and mesh.is_watertight and mesh.body_count==1)



def sweep():
    e = (-.15,0,.15)
    tip = K["tip"]
    margins = {}
    def minimum(key,v):
        margins[key] = min(margins.get(key,v),v)

    for left,right,front,back,depth,lip,cam in product(e,repeat=7):
        closed, opened = right-back, T+left-front
        minimum("stroke",opened-closed)
        minimum("pad_clear",4.75+closed-k.END-lip)
        minimum("roof_overlap",k.END+lip-tip-opened)
        minimum("open",tip+opened-GAP-lip)
        minimum("seat_depth",3+tip+closed+depth)
        minimum("engaged",-tip-closed-depth)
        minimum("tail_contact",k.TAIL+closed-k.C-cam)
        minimum("reach_budget",WALL+5+5.5-k.TAIL-opened)
        for s in (closed,opened):
            offset = abs(s-T/2-cam)-k.FLAT
            minimum("click_drop",(k.H-.15)*min(1,offset/(k.R+.15)))
    n = P["thumb"]
    peak = 0
    force = float("inf")
    for side,alignment,vertical,roof,tooth,preload,rise in product(e,repeat=7):
        play = K["play"]+side
        minimum("track",play)
        minimum("notch_side",n["notchWidth"]/2-k.W-play-abs(alignment))
        minimum("notch_low",k.F-HOME-n["notchFrom"]+vertical)
        minimum("notch_high",HOME+n["notchTo"]-k.Z-vertical)
        minimum("roof",K["roofGap"]+roof)
        minimum("stop_overlap",k.W-.55-play-tooth)
        minimum("slot_clear",.25+.55+tooth)
        minimum("preload",K["preload"]+preload)
        d = K["preload"]+preload+k.H+rise
        peak = max(peak,d+play)
        force = min(force,d*(k.H+rise)/(k.R+.15))
    require("fit_minima_mm",margins,min(margins.values())>=-1e-9 and margins["stroke"]>=3-1e-9)
    length = k.C-K["root"]
    stiffness = 1500*5*k.B**3/(4*length**3)
    strain = 1.5*k.B*peak/length**2
    gate_strain = 1.5*k.GATE*1.25/((k.A+k.D)/2-K['root'])**2
    require("estimated",dict(peak_strain=strain, assembly_strain=gate_strain, min_peak_push_N=force*stiffness,
                            min_drop_N=margins["click_drop"]*stiffness),max(strain,gate_strain)<.03)


def check():
    fixed = k.frame()
    gate = k.arm(False,0)
    stamp = box(-14,0,-10,10,0,4).cut(notch()).translate(V(0,0,HOME))
    export("rim",k.rim())
    export("bolt",k.bolt())
    sweep()
    spread = [k.arm(False,1.25),k.arm(True,.5)]
    clear("spread",[(k.arm(side,d*i/5),fixed) for side,d in [(False,1.25),(True,.5)] for i in range(6)])
    clear("insert",[(k.bolt(T+i*.5),p) for i in range(19) for p in [fixed,*spread]])
    clear("seat",[(k.bolt(T),k.arm(side,d*i/5+base))
                  for side,d,base in [(False,1.25,0),(True,.5-K['preload'],K['preload'])] for i in range(6)])
    steps = [(k.bolt(s),k.arm(True,k.deflection(s))) for s in
             sorted({i*T/24 for i in range(25)} | {T/2-k.FLAT,T/2+k.FLAT})]
    clear("slide",[(a,b) for a,b in steps]+[(a,p) for a,b in steps for p in [fixed,gate]]
          +[(b,fixed) for a,b in steps])
    clear("home",[(a,stamp) for a,b in steps])
    clear("release",[(k.bolt(T),stamp.translate(V(0,0,z))) for z in range(-5,10)])
    for name,pairs in [
        ("capture",[(k.bolt(s),stamp.translate(V(0,0,z))) for s in (0,.3) for z in (-.85,.85)]),
        ("stops",[(k.bolt(s).translate(V(0,y,z)),gate) for s in (-.3,T+.3)
                  for y in (0,K['play']+.15) for z in (0,.51)]),
        ("pull",[(k.bolt(s).translate(V(*delta)),fixed) for s in (0,T)
                 for delta in [(0,0,.7),(0,.8,0),(0,-.4,0),(0,0,-.3)]])]:
        v = min(vol(a,b) for a,b in pairs)
        require(name+"_interference_mm3",v,v>1e-5)
    (HERE/"data/lock6.json").write_text(json.dumps(dict(calculated=results),indent=2)+"\n",newline="\n")


if __name__ == "__main__":
    check()
